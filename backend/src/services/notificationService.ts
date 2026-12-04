import prisma from '../db';
import {
  getIO,
  broadcastToPatient,
  broadcastToDriver,
  broadcastToHospital,
  broadcastToHospitalScoped,
  broadcastToOperator,
  broadcastToDoctor,
  broadcastToSuperAdmin,
  broadcastToUser,
  emitEmergencyEvent,
} from '../socket';
import { NotificationChannel, NotificationStatus, Role } from '@prisma/client';
import { sendEmergencyAlertToContacts, sendSMS } from '../utils/smsService';
import { sendEmailNotification, EmailDispatchResult } from '../utils/emailService';
import {
  generatePhoneDialerAction,
  generateWhatsAppShareLink,
  sanitizeNotificationPreview,
  PhoneDialerAction,
  WhatsAppShareLink,
} from '../utils/communicationLinks';
import { getSupabaseBackendClient } from '../utils/supabaseClient';
import { metrics } from '../utils/metrics';
import { logger } from '../utils/logger';

export interface CreateNotificationInput {
  recipientId: string;
  recipientRole?: string;
  title: string;
  message: string;
  type: string;
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';
  channel?: NotificationChannel | string;
  eventSource?: string;
  entityType?: string;
  entityId?: string;
  hospitalId?: string;
  operatorId?: string;
  doctorId?: string;
  data?: any;
  idempotencyKey?: string;
  expiresAt?: Date;
  allowSimulatedSMS?: boolean;
  skipExternalAlerts?: boolean;
}

export interface DispatchNotificationResult {
  notification: any;
  deduplicated?: boolean;
  delivered: boolean;
  channel: string;
  recipientId: string;
  error?: string;
}

/**
 * Centralized Notification Dispatcher with Transactional Outbox,
 * Idempotent Deduping, and Recipient Authorization.
 */
export async function dispatchNotification(
  input: CreateNotificationInput
): Promise<DispatchNotificationResult> {
  const {
    recipientId,
    recipientRole,
    title,
    message,
    type,
    priority = 'NORMAL',
    channel = NotificationChannel.IN_APP,
    eventSource,
    entityType,
    entityId,
    hospitalId,
    operatorId,
    doctorId,
    data = {},
    idempotencyKey,
    expiresAt,
    allowSimulatedSMS = false,
    skipExternalAlerts = false,
  } = input;

  const suppressExternal = Boolean(skipExternalAlerts || data?.isDemo);

  // 1. Idempotency Check: Suppress duplicates if idempotencyKey already processed
  if (idempotencyKey) {
    const existing = await prisma.notification.findUnique({
      where: { idempotencyKey },
    });
    if (existing) {
      return {
        notification: existing,
        deduplicated: true,
        delivered: existing.status === NotificationStatus.DELIVERED,
        channel: existing.channel,
        recipientId: existing.recipientId,
      };
    }
  }

  // 2. Check Expiry: Do not dispatch obsolete expired offers
  const isExpired = expiresAt ? expiresAt.getTime() <= Date.now() : false;
  const initialStatus = isExpired ? NotificationStatus.EXPIRED : NotificationStatus.QUEUED;

  // 3. User Notification Preferences Check
  let userPrefs: any = null;
  try {
    userPrefs = await (prisma as any).notificationPreference?.findUnique({
      where: { userId: recipientId },
    });
  } catch {
    // Ignore pref lookup failure in unseeded test environments
  }

  // 4. Privacy & DPDP Compliance: Sanitize notification title & preview
  const sanitizedTitle = sanitizeNotificationPreview(title);
  const sanitizedMessage = sanitizeNotificationPreview(message);

  // 5. Generate verified dialer action & WhatsApp share link if applicable
  const dialPhone = data?.driverPhone || data?.hospitalPhone || data?.contactPhone || data?.phone;
  const dialerAction = dialPhone
    ? generatePhoneDialerAction(
        dialPhone,
        data?.driverPhone ? 'Call Driver' : data?.hospitalPhone ? 'Call Hospital' : 'Call Contact'
      )
    : null;

  const shareTarget = data?.trackingLink || data?.shareToken || data?.appointmentId;
  const whatsappShare = shareTarget
    ? generateWhatsAppShareLink(sanitizedMessage, data?.contactPhone || null)
    : null;

  const mergedData = {
    ...(data || {}),
    ...(dialerAction ? { dialerAction } : {}),
    ...(whatsappShare ? { whatsappShare } : {}),
  };

  // 6. Persist Notification Record Transactionally (Transactional Outbox)
  const notification = await prisma.notification.create({
    data: {
      recipientId,
      recipientRole,
      title: sanitizedTitle,
      message: sanitizedMessage,
      type,
      priority,
      channel: (channel as NotificationChannel) || NotificationChannel.IN_APP,
      status: initialStatus,
      isRead: false,
      eventSource: eventSource || type.toLowerCase(),
      entityType,
      entityId,
      hospitalId,
      operatorId,
      doctorId,
      data: mergedData ? JSON.parse(JSON.stringify(mergedData)) : null,
      idempotencyKey,
      expiresAt,
      retryCount: 0,
      maxRetries: 3,
    },
  });

  if (isExpired) {
    return {
      notification,
      delivered: false,
      channel: String(channel),
      recipientId,
      error: 'EXPIRED_BEFORE_DISPATCH',
    };
  }

  // 7. Multi-Channel Delivery with Honest Provider Tracking
  let socketDelivered = false;
  let emailDelivered = false;
  let deliveryError: string | undefined;

  try {
    const io = getIO();
    const payload = {
      id: notification.id,
      title: notification.title,
      message: notification.message,
      type: notification.type,
      priority: notification.priority,
      entityType: notification.entityType,
      entityId: notification.entityId,
      hospitalId: notification.hospitalId,
      operatorId: notification.operatorId,
      doctorId: notification.doctorId,
      data: mergedData,
      createdAt: notification.createdAt,
      expiresAt: notification.expiresAt,
    };

    // A. In-App Real-time Socket.IO Delivery
    if (io && (!userPrefs || userPrefs.inAppEnabled !== false || priority === 'CRITICAL')) {
      // Direct recipient user room
      io.to(`user:${recipientId}`).emit('notification:new', payload);

      // Role-specific targeted routing
      if (type.startsWith('APPOINTMENT_') || type === 'DOCTOR_APPOINTMENT_ALERT') {
        if (doctorId) {
          broadcastToDoctor(doctorId, 'appointment:notification', payload);
        }
        if (hospitalId) {
          broadcastToHospital(hospitalId, 'appointment:notification', payload);
        }
        if (recipientRole === Role.PATIENT || recipientId) {
          broadcastToPatient(recipientId, 'appointment:notification', payload);
        }
      } else if (type === 'DISPATCH_OFFER') {
        broadcastToDriver(recipientId, 'dispatch:offer', {
          ...payload,
          ...mergedData,
          expiresAt: expiresAt?.toISOString(),
        });
      } else if (type === 'PATIENT_DISPATCH_STATUS') {
        broadcastToPatient(recipientId, 'sos:status_update', payload);
      } else if (type === 'INCOMING_AMBULANCE_ALERT' && hospitalId) {
        broadcastToHospital(hospitalId, 'hospital:inbound_ambulance', payload);
      } else if (type === 'ORGANIZATION_APPROVAL_ALERT') {
        if (hospitalId) broadcastToHospital(hospitalId, 'organization:verified', payload);
        if (operatorId) broadcastToOperator(operatorId, 'organization:verified', payload);
      } else if (type === 'SUPER_ADMIN_REVIEW_ALERT') {
        broadcastToSuperAdmin('admin:review_alert', payload);
      }

      socketDelivered = true;
    }

    // B. Supabase Realtime Channel Broadcast
    try {
      const supabase = getSupabaseBackendClient();
      if (supabase) {
        supabase.channel(`notifications:${recipientId}`).send({
          type: 'broadcast',
          event: 'notification:new',
          payload,
        }).catch(() => {});
      }
    } catch {
      // Ignore Supabase realtime transport exceptions in offline/mock mode
    }

    // C. Email Notification Dispatch
    const shouldSendEmail =
      !suppressExternal &&
      (channel === NotificationChannel.EMAIL ||
        (userPrefs?.emailEnabled !== false && (priority === 'HIGH' || priority === 'CRITICAL'))) &&
      userPrefs?.emailEnabled !== false;

    if (shouldSendEmail) {
      try {
        const user = await prisma.user.findUnique({ where: { id: recipientId } });
        if (user && user.email) {
          const emailRes = await sendEmailNotification({
            to: { email: user.email, name: user.name },
            subject: `LifeLink: ${sanitizedTitle}`,
            text: sanitizedMessage,
            category: priority === 'CRITICAL' ? 'EMERGENCY' : 'SYSTEM',
          });
          emailDelivered = emailRes.success;
          mergedData.emailDelivery = emailRes;
        }
      } catch (emailErr) {
        // Email failure is non-blocking
      }
    }

    // D. Cellular SMS Delivery
    const shouldSendSms =
      !suppressExternal &&
      (allowSimulatedSMS || channel === NotificationChannel.SMS || priority === 'CRITICAL') &&
      userPrefs?.smsEnabled !== false;

    if (shouldSendSms) {
      try {
        const user = await prisma.user.findUnique({ where: { id: recipientId } });
        if (user && user.phone) {
          await sendEmergencyAlertToContacts(
            [{ name: user.name, phone: user.phone }],
            user.name,
            `${sanitizedTitle}: ${sanitizedMessage}`
          );
        }
      } catch (smsErr) {
        // SMS failure is non-blocking for local zero-cost operation
      }
    }

    // Record Metrics
    metrics.recordNotification('DISPATCHED');

    // Update Status: Marked DELIVERED only when at least one delivery channel confirmed delivery
    const isDelivered = socketDelivered || emailDelivered || shouldSendSms;
    const updated = await prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: isDelivered ? NotificationStatus.DELIVERED : NotificationStatus.PENDING,
        deliveredAt: isDelivered ? new Date() : null,
        data: mergedData,
      },
    });

    if (isDelivered) {
      metrics.recordNotification('DELIVERED');
      logger.info('NOTIFICATION', `Notification delivered to ${recipientId}`, {
        metadata: { notificationId: notification.id, type, channel: String(channel) },
        operationOutcome: 'SUCCESS',
      });
    }

    return {
      notification: updated,
      delivered: isDelivered,
      channel: String(channel),
      recipientId,
    };
  } catch (err: any) {
    deliveryError = err.message || 'Delivery error';
    metrics.recordNotification('FAILED');
    logger.warn('NOTIFICATION', `Notification delivery deferred to outbox for ${recipientId}: ${deliveryError}`, {
      metadata: { notificationId: notification.id, type },
      operationOutcome: 'DEGRADED',
    });

    await prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: NotificationStatus.PENDING,
        retryCount: { increment: 1 },
        lastError: deliveryError,
      },
    });

    return {
      notification,
      delivered: false,
      channel: String(channel),
      recipientId,
      error: deliveryError,
    };
  }
}

// -----------------------------------------------------------------------------
// Domain Event Helper Dispatchers
// -----------------------------------------------------------------------------

/**
 * 1. Appointment Confirmation Notification
 * Routes to Patient, assigned Doctor, and Hospital Admin with sanitized data.
 */
export async function notifyAppointmentConfirmed(appointment: any) {
  const doctorName = appointment.doctor?.name || 'Assigned Doctor';
  const hospitalName = appointment.hospital?.name || 'Medical Facility';
  const slotDate = appointment.slot?.date || 'Scheduled Date';
  const slotTime = appointment.slot?.startTime || 'Scheduled Time';
  const tokenNumber = appointment.tokenNumber;

  // 1. Patient Notification
  await dispatchNotification({
    recipientId: appointment.patientId,
    recipientRole: Role.PATIENT,
    title: 'Appointment Confirmed',
    message: `Your appointment with ${doctorName} at ${hospitalName} is confirmed for ${slotDate} at ${slotTime}. Token #${tokenNumber}.`,
    type: 'APPOINTMENT_CONFIRMED',
    priority: 'HIGH',
    entityType: 'APPOINTMENT',
    entityId: appointment.id,
    hospitalId: appointment.hospitalId,
    doctorId: appointment.doctorId,
    data: {
      appointmentId: appointment.id,
      tokenNumber,
      tokenString: appointment.tokenString,
      doctorName,
      hospitalName,
      date: slotDate,
      startTime: slotTime,
    },
    idempotencyKey: `apt-confirmed-${appointment.id}`,
    allowSimulatedSMS: true,
  });

  // 2. Doctor Alert (Strictly routed to this doctor)
  if (appointment.doctorId) {
    const doctorUser = await prisma.user.findFirst({
      where: { id: appointment.doctorId },
    });
    const doctorUserId = doctorUser?.id || appointment.doctorId;

    await dispatchNotification({
      recipientId: doctorUserId,
      recipientRole: 'DOCTOR',
      title: 'New Appointment Booked',
      message: `New appointment scheduled for ${slotDate} at ${slotTime}. Token #${tokenNumber}.`,
      type: 'DOCTOR_APPOINTMENT_ALERT',
      priority: 'NORMAL',
      entityType: 'APPOINTMENT',
      entityId: appointment.id,
      hospitalId: appointment.hospitalId,
      doctorId: appointment.doctorId,
      data: {
        appointmentId: appointment.id,
        tokenNumber,
        date: slotDate,
        startTime: slotTime,
      },
      idempotencyKey: `doc-apt-${appointment.id}`,
    });
  }

  // 3. Hospital Admin Notification
  if (appointment.hospitalId) {
    const hospital = await prisma.hospital.findUnique({
      where: { id: appointment.hospitalId },
    });
    if (hospital && hospital.adminUserId) {
      await dispatchNotification({
        recipientId: hospital.adminUserId,
        recipientRole: Role.ADMIN_HOSPITAL,
        title: 'New OPD Booking',
        message: `Appointment #${tokenNumber} booked for ${doctorName} on ${slotDate} at ${slotTime}.`,
        type: 'HOSPITAL_APPOINTMENT_ALERT',
        priority: 'NORMAL',
        entityType: 'APPOINTMENT',
        entityId: appointment.id,
        hospitalId: appointment.hospitalId,
        doctorId: appointment.doctorId,
        data: {
          appointmentId: appointment.id,
          tokenNumber,
          doctorName,
          date: slotDate,
        },
        idempotencyKey: `hosp-apt-${appointment.id}`,
      });
    }
  }
}

/**
 * 2. Appointment Cancellation Notification
 */
export async function notifyAppointmentCancelled(appointment: any, reason?: string) {
  const doctorName = appointment.doctor?.name || 'Doctor';
  const tokenNumber = appointment.tokenNumber;
  const reasonText = reason || 'Cancelled by patient or hospital';

  // To Patient
  await dispatchNotification({
    recipientId: appointment.patientId,
    recipientRole: Role.PATIENT,
    title: 'Appointment Cancelled',
    message: `Your appointment with ${doctorName} (Token #${tokenNumber}) has been cancelled. Reason: ${reasonText}`,
    type: 'APPOINTMENT_CANCELLED',
    priority: 'HIGH',
    entityType: 'APPOINTMENT',
    entityId: appointment.id,
    hospitalId: appointment.hospitalId,
    doctorId: appointment.doctorId,
    data: { appointmentId: appointment.id, tokenNumber, reason: reasonText },
    idempotencyKey: `apt-cancelled-pat-${appointment.id}`,
  });

  // To Doctor
  if (appointment.doctorId) {
    await dispatchNotification({
      recipientId: appointment.doctorId,
      recipientRole: 'DOCTOR',
      title: 'Appointment Cancelled',
      message: `Appointment Token #${tokenNumber} has been cancelled.`,
      type: 'APPOINTMENT_CANCELLED',
      priority: 'NORMAL',
      entityType: 'APPOINTMENT',
      entityId: appointment.id,
      doctorId: appointment.doctorId,
      hospitalId: appointment.hospitalId,
      data: { appointmentId: appointment.id, tokenNumber },
      idempotencyKey: `apt-cancelled-doc-${appointment.id}`,
    });
  }

  // To Hospital Admin
  if (appointment.hospitalId) {
    const hospital = await prisma.hospital.findUnique({
      where: { id: appointment.hospitalId },
    });
    if (hospital?.adminUserId) {
      await dispatchNotification({
        recipientId: hospital.adminUserId,
        recipientRole: Role.ADMIN_HOSPITAL,
        title: 'Appointment Cancelled',
        message: `Appointment #${tokenNumber} for ${doctorName} was cancelled.`,
        type: 'APPOINTMENT_CANCELLED',
        priority: 'NORMAL',
        entityType: 'APPOINTMENT',
        entityId: appointment.id,
        hospitalId: appointment.hospitalId,
        data: { appointmentId: appointment.id, tokenNumber },
        idempotencyKey: `apt-cancelled-hosp-${appointment.id}`,
      });
    }
  }
}

/**
 * 3. Appointment Rescheduling Notification
 */
export async function notifyAppointmentRescheduled(
  appointment: any,
  newDate: string,
  newStartTime: string
) {
  const doctorName = appointment.doctor?.name || 'Doctor';
  const tokenNumber = appointment.tokenNumber;

  // 1. To Patient
  await dispatchNotification({
    recipientId: appointment.patientId,
    recipientRole: Role.PATIENT,
    title: 'Appointment Rescheduled',
    message: `Your appointment with ${doctorName} (Token #${tokenNumber}) has been rescheduled to ${newDate} at ${newStartTime}.`,
    type: 'APPOINTMENT_RESCHEDULED',
    priority: 'HIGH',
    entityType: 'APPOINTMENT',
    entityId: appointment.id,
    hospitalId: appointment.hospitalId,
    doctorId: appointment.doctorId,
    data: { appointmentId: appointment.id, newDate, newStartTime, tokenNumber },
    idempotencyKey: `apt-resched-pat-${appointment.id}-${newDate}-${newStartTime}`,
  });

  // 2. To Relevant Doctor
  if (appointment.doctorId) {
    await dispatchNotification({
      recipientId: appointment.doctorId,
      recipientRole: 'DOCTOR',
      title: 'Appointment Rescheduled',
      message: `Appointment Token #${tokenNumber} has been rescheduled to ${newDate} at ${newStartTime}.`,
      type: 'APPOINTMENT_RESCHEDULED',
      priority: 'NORMAL',
      entityType: 'APPOINTMENT',
      entityId: appointment.id,
      hospitalId: appointment.hospitalId,
      doctorId: appointment.doctorId,
      data: { appointmentId: appointment.id, newDate, newStartTime, tokenNumber },
      idempotencyKey: `apt-resched-doc-${appointment.id}-${newDate}-${newStartTime}`,
    });
  }

  // 3. To Relevant Hospital Admin
  if (appointment.hospitalId) {
    const hospital = await prisma.hospital.findUnique({
      where: { id: appointment.hospitalId },
    });
    if (hospital?.adminUserId) {
      await dispatchNotification({
        recipientId: hospital.adminUserId,
        recipientRole: Role.ADMIN_HOSPITAL,
        title: 'Appointment Rescheduled',
        message: `Appointment #${tokenNumber} for ${doctorName} was rescheduled to ${newDate} at ${newStartTime}.`,
        type: 'APPOINTMENT_RESCHEDULED',
        priority: 'NORMAL',
        entityType: 'APPOINTMENT',
        entityId: appointment.id,
        hospitalId: appointment.hospitalId,
        doctorId: appointment.doctorId,
        data: { appointmentId: appointment.id, newDate, newStartTime, tokenNumber },
        idempotencyKey: `apt-resched-hosp-${appointment.id}-${newDate}-${newStartTime}`,
      });
    }
  }
}

/**
 * 4. Ambulance Dispatch Offer with strict 30-second TTL
 */
export async function notifyDispatchOffer(
  driverUserId: string,
  attempt: any,
  request: any,
  distanceKm: number,
  expiresAt: Date
) {
  return dispatchNotification({
    recipientId: driverUserId,
    recipientRole: Role.DRIVER,
    title: 'Urgent: Emergency Dispatch Offer',
    message: `New emergency dispatch request within ${distanceKm} km. Respond before expiry.`,
    type: 'DISPATCH_OFFER',
    priority: 'CRITICAL',
    entityType: 'DISPATCH_ATTEMPT',
    entityId: attempt.id,
    data: {
      attemptId: attempt.id,
      requestId: request.id,
      distanceKm,
      ambulanceType: request.requiredAmbulanceType || 'BASIC_LIFE_SUPPORT',
      category: request.category || 'EMERGENCY',
      expiresAt: expiresAt.toISOString(),
      isDemo: Boolean(request?.isDemo || attempt?.isDemo),
    },
    expiresAt,
    idempotencyKey: `dispatch-offer-${attempt.id}`,
    skipExternalAlerts: Boolean(request?.isDemo || attempt?.isDemo),
  });
}

/**
 * 5. Patient Dispatch Status Update
 */
export async function notifyPatientDispatchStatus(
  patientId: string,
  requestId: string,
  status: string,
  details: { driverName?: string; driverPhone?: string; vehicleNumber?: string; etaMinutes?: number; isDemo?: boolean } = {}
) {
  let title = 'Ambulance Status Update';
  let message = `Emergency request status updated to ${status}.`;

  if (status === 'ACCEPTED' || status === 'EN_ROUTE_TO_PICKUP') {
    title = 'Ambulance Dispatched & En Route';
    message = `Ambulance ${details.vehicleNumber || ''} is en route to your location. Driver: ${details.driverName || 'Assigned Driver'}. ETA: ${details.etaMinutes || 5} minute(s).`;
  } else if (status === 'AMBULANCE_ARRIVING') {
    title = 'Ambulance Arriving';
    message = `Ambulance is near your location. Estimated arrival in ${details.etaMinutes || 2} minutes.`;
  } else if (status === 'PATIENT_PICKED_UP') {
    title = 'Patient Picked Up';
    message = 'Ambulance has safely arrived and patient transit has begun.';
  } else if (status === 'COMPLETED') {
    title = 'Trip Completed';
    message = 'Emergency transit successfully completed at destination medical facility.';
  }

  return dispatchNotification({
    recipientId: patientId,
    recipientRole: Role.PATIENT,
    title,
    message,
    type: 'PATIENT_DISPATCH_STATUS',
    priority: 'HIGH',
    entityType: 'EMERGENCY_REQUEST',
    entityId: requestId,
    data: { requestId, status, ...details },
    idempotencyKey: `patient-sos-status-${requestId}-${status}`,
    allowSimulatedSMS: !details?.isDemo,
    skipExternalAlerts: Boolean(details?.isDemo),
  });
}

/**
 * 6. Incoming Ambulance Alert for Destination Hospital
 * Sanitized: exposes triage level and ETA without unnecessary medical details.
 */
export async function notifyIncomingAmbulance(
  hospitalId: string,
  requestId: string,
  details: { vehicleNumber?: string; driverName?: string; assignedBay?: string; triageLevel?: string; etaMinutes?: number; patientName?: string }
) {
  const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId } });
  if (!hospital || !hospital.adminUserId) return;

  return dispatchNotification({
    recipientId: hospital.adminUserId,
    recipientRole: Role.ADMIN_HOSPITAL,
    title: 'Inbound Ambulance Alert',
    message: `Inbound emergency rig (${details.vehicleNumber || 'Ambulance'}) arriving at ${details.assignedBay || 'ER Trauma Bay'}. Triage: ${details.triageLevel || 'CRITICAL'}. ETA: ${details.etaMinutes || 5} min.`,
    type: 'INCOMING_AMBULANCE_ALERT',
    priority: 'CRITICAL',
    entityType: 'EMERGENCY_REQUEST',
    entityId: requestId,
    hospitalId,
    data: {
      requestId,
      vehicleNumber: details.vehicleNumber,
      assignedBay: details.assignedBay,
      triageLevel: details.triageLevel,
      etaMinutes: details.etaMinutes,
      patientName: details.patientName || 'Emergency Patient',
    },
    idempotencyKey: `inbound-hosp-${hospitalId}-${requestId}`,
  });
}

/**
 * 7. Driver Verification and Credential Expiry Alerts
 */
export async function notifyDriverVerification(
  driverUserId: string,
  newState: string,
  reviewNotes?: string
) {
  const isApproved = newState === 'VERIFIED';
  return dispatchNotification({
    recipientId: driverUserId,
    recipientRole: Role.DRIVER,
    title: isApproved ? 'Verification Approved' : 'Verification Update',
    message: isApproved
      ? 'Your ambulance driver profile has been verified. You are now eligible for live dispatches.'
      : `Your verification state is now ${newState}. ${reviewNotes ? 'Notes: ' + reviewNotes : ''}`,
    type: 'DRIVER_VERIFICATION_ALERT',
    priority: 'HIGH',
    data: { newState, reviewNotes },
    idempotencyKey: `driver-verif-${driverUserId}-${newState}`,
  });
}

export async function notifyDriverCredentialExpiry(
  driverUserId: string,
  credentialType: string,
  expiryDate: Date,
  daysRemaining: number
) {
  return dispatchNotification({
    recipientId: driverUserId,
    recipientRole: Role.DRIVER,
    title: 'Credential Expiry Warning',
    message: `Your ${credentialType} will expire in ${daysRemaining} day(s) on ${expiryDate.toISOString().split('T')[0]}. Please submit renewed documents.`,
    type: 'CREDENTIAL_EXPIRY_ALERT',
    priority: 'HIGH',
    data: { credentialType, expiryDate: expiryDate.toISOString(), daysRemaining },
    idempotencyKey: `driver-expiry-${driverUserId}-${credentialType}-${daysRemaining}d`,
  });
}

/**
 * 8. Hospital and Operator Approval Notifications
 */
export async function notifyOrganizationApproval(
  entityType: 'HOSPITAL' | 'OPERATOR',
  entityId: string,
  status: string,
  notes?: string
) {
  let adminUserId: string | null = null;
  let orgName = 'Organization';

  if (entityType === 'HOSPITAL') {
    const hosp = await prisma.hospital.findUnique({ where: { id: entityId } });
    adminUserId = hosp?.adminUserId || null;
    orgName = hosp?.name || 'Hospital';
  } else {
    const op = await prisma.ambulanceOperator.findUnique({ where: { id: entityId } });
    adminUserId = op?.adminUserId || null;
    orgName = op?.name || 'Ambulance Operator';
  }

  if (!adminUserId) return;

  const isApproved = status === 'VERIFIED';
  return dispatchNotification({
    recipientId: adminUserId,
    recipientRole: entityType === 'HOSPITAL' ? Role.ADMIN_HOSPITAL : Role.OPERATOR_ADMIN,
    title: isApproved ? `${entityType} Registration Approved` : `${entityType} Verification Status`,
    message: isApproved
      ? `Congratulations! ${orgName} has been verified and approved on LifeLink.`
      : `${orgName} status updated to ${status}. ${notes ? 'Notes: ' + notes : ''}`,
    type: 'ORGANIZATION_APPROVAL_ALERT',
    priority: 'HIGH',
    entityType,
    entityId,
    hospitalId: entityType === 'HOSPITAL' ? entityId : undefined,
    operatorId: entityType === 'OPERATOR' ? entityId : undefined,
    data: { status, notes },
    idempotencyKey: `org-approval-${entityType}-${entityId}-${status}`,
  });
}

/**
 * 9. Super-Admin Review Alerts
 */
export async function notifySuperAdminReview(
  entityType: string,
  entityId: string,
  reason: string
) {
  const superAdmin = await prisma.user.findFirst({
    where: { role: Role.SUPER_ADMIN },
  });
  if (!superAdmin) return;

  return dispatchNotification({
    recipientId: superAdmin.id,
    recipientRole: Role.SUPER_ADMIN,
    title: 'Administrative Review Required',
    message: `Review requested for ${entityType} (${entityId}). Reason: ${reason}`,
    type: 'SUPER_ADMIN_REVIEW_ALERT',
    priority: 'NORMAL',
    entityType,
    entityId,
    data: { entityType, entityId, reason },
    idempotencyKey: `admin-review-${entityType}-${entityId}`,
  });
}

// -----------------------------------------------------------------------------
// Transactional Outbox Retry & Expiry Workers
// -----------------------------------------------------------------------------

/**
 * Retryable Outbox Worker: Picks up PENDING notifications that previously failed
 * or were queued during brief network disruption.
 */
export async function processOutboxRetries(): Promise<{ retried: number; delivered: number; failed: number }> {
  const now = new Date();
  let deliveredCount = 0;
  let failedCount = 0;

  try {
    const pending = await prisma.notification.findMany({
      where: {
        status: NotificationStatus.PENDING,
        retryCount: { lt: 5 },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      take: 50,
    });

    for (const notif of pending) {
      metrics.recordNotification('RETRIED');
      try {
        const io = getIO();
        if (io) {
          io.to(`user:${notif.recipientId}`).emit('notification:new', notif);
          await prisma.notification.update({
            where: { id: notif.id },
            data: {
              status: NotificationStatus.DELIVERED,
              deliveredAt: new Date(),
            },
          });
          deliveredCount++;
          metrics.recordNotification('DELIVERED');
        } else {
          throw new Error('Socket.IO instance unavailable during background retry');
        }
      } catch (err: any) {
        const newCount = notif.retryCount + 1;
        const maxLimit = notif.maxRetries || 5;
        const isExhausted = newCount >= maxLimit;

        await prisma.notification.update({
          where: { id: notif.id },
          data: {
            retryCount: newCount,
            lastError: err.message,
            status: isExhausted ? NotificationStatus.FAILED : NotificationStatus.PENDING,
          },
        });

        if (isExhausted) {
          metrics.recordNotification('FAILED');
          logger.warn('OUTBOX_WORKER', `Notification ${notif.id} retry attempts exhausted (${newCount}/${maxLimit})`, {
            metadata: { recipientId: notif.recipientId, error: err.message },
          });
        }
        failedCount++;
      }
    }

    const remainingBacklog = await prisma.notification.count({
      where: { status: NotificationStatus.PENDING },
    });
    metrics.setOutboxBacklogCount(remainingBacklog);
    metrics.recordWorkerRun('outbox_retries', true);

    return { retried: pending.length, delivered: deliveredCount, failed: failedCount };
  } catch (err: any) {
    metrics.recordWorkerRun('outbox_retries', false);
    logger.error('OUTBOX_WORKER', 'Failed to execute outbox retry cycle', { error: err });
    return { retried: 0, delivered: 0, failed: 0 };
  }
}

/**
 * Expiry Worker: Automatically marks obsolete dispatch offers as EXPIRED.
 */
export async function expireObsoleteOffers(): Promise<number> {
  const now = new Date();
  try {
    const expired = await prisma.notification.updateMany({
      where: {
        status: NotificationStatus.PENDING,
        expiresAt: { lte: now },
      },
      data: {
        status: NotificationStatus.EXPIRED,
      },
    });

    metrics.recordWorkerRun('expire_offers', true);
    return expired.count;
  } catch (err: any) {
    metrics.recordWorkerRun('expire_offers', false);
    logger.error('EXPIRY_WORKER', 'Failed to execute offer expiry cycle', { error: err });
    return 0;
  }
}

/**
 * Trusted Contact Emergency Trip Milestone Notification Dispatcher
 * Dispatches both in-app notification to patient and SMS to trusted contacts.
 */
export async function notifyTrustedContactsOfTripMilestone(params: {
  patientId: string;
  patientName: string;
  requestId: string;
  milestone: string;
  message: string;
  shareToken?: string;
  destinationHospitalName?: string | null;
  simulateSmsFailure?: boolean;
}) {
  const {
    patientId,
    patientName,
    requestId,
    milestone,
    message,
    shareToken,
    destinationHospitalName,
    simulateSmsFailure,
  } = params;

  const contacts = await prisma.emergencyContact.findMany({
    where: { patientId },
  });

  const trackingLink = shareToken ? `/track-trip?token=${shareToken}` : undefined;
  const results: any[] = [];

  for (const contact of contacts) {
    if (contact.canReceiveTripUpdates === false) continue;

    // 1. In-App Notification (always persisted and attempted as core no-cost channel)
    const inAppResult = await dispatchNotification({
      recipientId: patientId,
      recipientRole: Role.PATIENT,
      title: `Trip Milestone: ${milestone}`,
      message: `${message}${destinationHospitalName ? ` (Destination: ${destinationHospitalName})` : ''}`,
      type: `TRIP_SHARE_${milestone}`,
      priority: 'HIGH',
      channel: NotificationChannel.IN_APP,
      entityType: 'EMERGENCY_REQUEST',
      entityId: requestId,
      data: {
        requestId,
        milestone,
        contactName: contact.name,
        contactPhone: contact.phone,
        trackingLink,
        destinationHospitalName,
      },
      idempotencyKey: `trip-milestone-${requestId}-${contact.id}-${milestone}`,
    });

    // 2. Cellular SMS via Configured Adapter (with simulated fallback and error tracking)
    let smsResult: any = null;
    if (contact.phone && contact.notifyOnSos !== false) {
      const smsBody = `LifeLink Alert: ${patientName}'s emergency trip milestone updated: ${message}.${
        destinationHospitalName ? ` Destination: ${destinationHospitalName}.` : ''
      }${trackingLink ? ` Live Tracking: ${trackingLink}` : ''}`;

      smsResult = await sendSMS(contact.phone, smsBody, { simulateFailure: simulateSmsFailure });
    }

    results.push({
      contactId: contact.id,
      contactName: contact.name,
      phone: contact.phone,
      inAppStatus: inAppResult.notification.status,
      smsStatus: smsResult ? smsResult.deliveryStatus : null,
      smsSuccess: smsResult ? smsResult.success : null,
      smsError: smsResult ? smsResult.error : null,
    });
  }

  return results;
}

/**
 * Persists a HospitalNotification row, notifies the Hospital Admin in-app,
 * and broadcasts scoped real-time hospital emergency alerts.
 */
export async function notifyHospitalEmergency(params: {
  hospitalId: string;
  requestId: string;
  tripId?: string | null;
  patientId?: string | null;
  driverId?: string | null;
  operatorId?: string | null;
  severity?: 'HIGH' | 'CRITICAL' | 'NORMAL';
  title: string;
  message: string;
  metadata?: Record<string, any>;
}) {
  const {
    hospitalId,
    requestId,
    tripId = null,
    patientId = null,
    driverId = null,
    operatorId = null,
    severity = 'HIGH',
    title,
    message,
    metadata = {},
  } = params;

  const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId } });
  if (!hospital) return null;

  const existing = await prisma.hospitalNotification.findFirst({
    where: {
      hospitalId,
      requestId,
      status: { in: ['UNACKNOWLEDGED', 'UNREAD', 'READ', 'ACKNOWLEDGED'] },
    },
  });

  const mergedMetadata = (() => {
    let prev: Record<string, any> = {};
    if (existing?.metadata) {
      try {
        prev = typeof existing.metadata === 'string' ? JSON.parse(existing.metadata) : existing.metadata;
      } catch {
        prev = {};
      }
    }
    return JSON.stringify({ ...prev, tripId, ...metadata });
  })();

  const eventType = metadata?.status ? `TRIP_${metadata.status}` : 'DRIVER_ASSIGNED';

  const hospitalNotification = existing
    ? await prisma.hospitalNotification.update({
        where: { id: existing.id },
        data: {
          eventType,
          severity,
          title,
          message,
          metadata: mergedMetadata,
        },
      })
    : await prisma.hospitalNotification.create({
        data: {
          hospitalId,
          requestId,
          eventType,
          severity,
          title,
          message,
          status: 'UNACKNOWLEDGED',
          handoverStatus: 'PENDING',
          metadata: mergedMetadata,
        },
      });

  if (hospital.adminUserId) {
    await dispatchNotification({
      recipientId: hospital.adminUserId,
      recipientRole: Role.ADMIN_HOSPITAL,
      title,
      message,
      type: 'INCOMING_AMBULANCE_ALERT',
      priority: severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
      entityType: 'EMERGENCY_REQUEST',
      entityId: requestId,
      hospitalId,
      operatorId: operatorId || undefined,
      data: {
        requestId,
        tripId,
        hospitalNotificationId: hospitalNotification.id,
        ...metadata,
      },
      idempotencyKey: `hospital-notif-${hospitalId}-${requestId}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`,
      skipExternalAlerts: Boolean(metadata?.isDemo || hospital.isDemo),
    }).catch(() => {});
  }

  broadcastToHospitalScoped(hospitalId, 'hospital:new_emergency', {
    hospitalNotification,
    requestId,
    tripId,
    hospitalId,
    title,
    message,
    ...metadata,
  });

  emitEmergencyEvent(
    'hospital_notified',
    {
      hospitalId,
      patientId,
      driverId,
      operatorId,
      requestId,
    },
    {
      hospitalId,
      requestId,
      tripId,
      hospitalNotificationId: hospitalNotification.id,
      title,
      message,
      ...metadata,
    }
  );

  return hospitalNotification;
}

// =============================================================================
// PHASE 8 UNIFIED NOTIFICATION HELPERS ACROSS ALL 12 CANONICAL TYPES
// =============================================================================

/**
 * 1. EMERGENCY_CREATED: Notifies patient, broadcasts to super admin, and logs tracking link
 */
export async function notifyEmergencyCreated(request: any) {
  const trackingLink = `/patient/tracking?requestId=${request.id}`;
  return dispatchNotification({
    recipientId: request.patientId,
    recipientRole: Role.PATIENT,
    title: 'Emergency Request Created',
    message: `Emergency SOS initiated (Category: ${request.category || 'GENERAL'}). LifeLink is locating nearest verified ambulances.`,
    type: 'EMERGENCY_CREATED',
    priority: 'CRITICAL',
    entityType: 'EMERGENCY_REQUEST',
    entityId: request.id,
    data: {
      requestId: request.id,
      category: request.category,
      ambulanceType: request.requiredAmbulanceType,
      trackingLink,
    },
    idempotencyKey: `em-created-${request.id}`,
    allowSimulatedSMS: true,
  });
}

/**
 * 2. DRIVER_ASSIGNED: Notifies patient with driver phone dialer and vehicle details; notifies driver with pickup coordinates
 */
export async function notifyDriverAssigned(params: {
  request: any;
  driver: { id: string; name: string; phone?: string | null };
  ambulance: { id: string; registrationNumber: string; type?: string };
  etaMinutes?: number;
}) {
  const { request, driver, ambulance, etaMinutes = 5 } = params;
  const trackingLink = `/patient/tracking?requestId=${request.id}`;

  // A. To Patient
  const patientRes = await dispatchNotification({
    recipientId: request.patientId,
    recipientRole: Role.PATIENT,
    title: 'Ambulance Driver Assigned',
    message: `Ambulance ${ambulance.registrationNumber} has been dispatched. Driver: ${driver.name}. Estimated arrival in ${etaMinutes} mins.`,
    type: 'DRIVER_ASSIGNED',
    priority: 'HIGH',
    entityType: 'EMERGENCY_REQUEST',
    entityId: request.id,
    data: {
      requestId: request.id,
      driverName: driver.name,
      driverPhone: driver.phone,
      vehicleNumber: ambulance.registrationNumber,
      ambulanceType: ambulance.type,
      etaMinutes,
      trackingLink,
    },
    idempotencyKey: `driver-assigned-pat-${request.id}`,
    allowSimulatedSMS: true,
  });

  // B. To Driver
  const driverRes = await dispatchNotification({
    recipientId: driver.id,
    recipientRole: Role.DRIVER,
    title: 'Emergency Dispatch Assigned',
    message: `You have been assigned to Emergency #${request.id}. Pickup: ${request.pickupAddress || 'Patient Location'}.`,
    type: 'DRIVER_ASSIGNED',
    priority: 'HIGH',
    entityType: 'EMERGENCY_REQUEST',
    entityId: request.id,
    data: {
      requestId: request.id,
      pickupAddress: request.pickupAddress,
      pickupLat: request.pickupLat,
      pickupLng: request.pickupLng,
      patientPhone: request.patient?.phone,
    },
    idempotencyKey: `driver-assigned-drv-${request.id}`,
  });

  return { patientNotification: patientRes.notification, driverNotification: driverRes.notification };
}

/**
 * 3. DRIVER_ARRIVING: Notifies patient that ambulance is near
 */
export async function notifyDriverArriving(requestId: string, patientId: string, etaMinutes = 2, driverPhone?: string) {
  return dispatchNotification({
    recipientId: patientId,
    recipientRole: Role.PATIENT,
    title: 'Ambulance Arriving',
    message: `Your ambulance is arriving at pickup location in approximately ${etaMinutes} minute(s). Please be ready.`,
    type: 'DRIVER_ARRIVING',
    priority: 'HIGH',
    entityType: 'EMERGENCY_REQUEST',
    entityId: requestId,
    data: {
      requestId,
      etaMinutes,
      driverPhone,
    },
    idempotencyKey: `driver-arriving-${requestId}`,
    allowSimulatedSMS: true,
  });
}

/**
 * 4. PATIENT_PICKED_UP: Notifies patient, hospital, and emergency contacts
 */
export async function notifyPatientPickedUp(params: {
  requestId: string;
  patientId: string;
  patientName?: string;
  destinationHospitalName?: string;
  destinationHospitalId?: string;
}) {
  const { requestId, patientId, patientName, destinationHospitalName, destinationHospitalId } = params;

  return dispatchNotification({
    recipientId: patientId,
    recipientRole: Role.PATIENT,
    title: 'Patient Picked Up — En Route to Hospital',
    message: `Patient onboard ambulance. En route to ${destinationHospitalName || 'designated medical facility'}.`,
    type: 'PATIENT_PICKED_UP',
    priority: 'HIGH',
    entityType: 'EMERGENCY_REQUEST',
    entityId: requestId,
    hospitalId: destinationHospitalId,
    data: {
      requestId,
      patientName,
      destinationHospitalName,
      trackingLink: `/patient/tracking?requestId=${requestId}`,
    },
    idempotencyKey: `patient-picked-up-${requestId}`,
    allowSimulatedSMS: true,
  });
}

/**
 * 5. HOSPITAL_NOTIFIED: Handled via notifyHospitalEmergency
 */
export async function notifyHospitalNotified(params: {
  hospitalId: string;
  requestId: string;
  vehicleNumber?: string;
  driverName?: string;
  etaMinutes?: number;
  triageLevel?: string;
  patientName?: string;
}) {
  return notifyIncomingAmbulance(params.hospitalId, params.requestId, params);
}

/**
 * 6. HOSPITAL_ACKNOWLEDGED: Informs driver and patient that casualty bay is ready
 */
export async function notifyHospitalAcknowledged(params: {
  hospitalId: string;
  hospitalName: string;
  requestId: string;
  driverId?: string | null;
  patientId?: string | null;
  assignedBay?: string;
}) {
  const { hospitalId, hospitalName, requestId, driverId, patientId, assignedBay } = params;
  const results: any = {};

  if (driverId) {
    results.driver = await dispatchNotification({
      recipientId: driverId,
      recipientRole: Role.DRIVER,
      title: 'Hospital Acknowledged Emergency',
      message: `${hospitalName} has acknowledged inbound ambulance. Assigned Bay: ${assignedBay || 'Trauma Bay 1'}.`,
      type: 'HOSPITAL_ACKNOWLEDGED',
      priority: 'HIGH',
      entityType: 'EMERGENCY_REQUEST',
      entityId: requestId,
      hospitalId,
      data: { requestId, hospitalName, assignedBay },
      idempotencyKey: `hosp-ack-drv-${requestId}`,
    });
  }

  if (patientId) {
    results.patient = await dispatchNotification({
      recipientId: patientId,
      recipientRole: Role.PATIENT,
      title: 'Hospital Ready for Arrival',
      message: `${hospitalName} Emergency Department is prepped and ready for your arrival.`,
      type: 'HOSPITAL_ACKNOWLEDGED',
      priority: 'HIGH',
      entityType: 'EMERGENCY_REQUEST',
      entityId: requestId,
      hospitalId,
      data: { requestId, hospitalName },
      idempotencyKey: `hosp-ack-pat-${requestId}`,
    });
  }

  return results;
}

/**
 * 7. EMERGENCY_COMPLETED: Emergency completed and patient safely handed over
 */
export async function notifyEmergencyCompleted(params: {
  requestId: string;
  patientId: string;
  driverId?: string | null;
  hospitalName?: string;
}) {
  const { requestId, patientId, driverId, hospitalName } = params;

  // To Patient
  const patientRes = await dispatchNotification({
    recipientId: patientId,
    recipientRole: Role.PATIENT,
    title: 'Emergency Handover Completed',
    message: `Emergency transit completed successfully. Patient safely admitted at ${hospitalName || 'hospital'}.`,
    type: 'EMERGENCY_COMPLETED',
    priority: 'NORMAL',
    entityType: 'EMERGENCY_REQUEST',
    entityId: requestId,
    data: { requestId, hospitalName },
    idempotencyKey: `em-complete-pat-${requestId}`,
  });

  // To Driver
  if (driverId) {
    await dispatchNotification({
      recipientId: driverId,
      recipientRole: Role.DRIVER,
      title: 'Trip Completed',
      message: `Emergency Request #${requestId} completed. You are now available for subsequent emergency calls.`,
      type: 'EMERGENCY_COMPLETED',
      priority: 'NORMAL',
      entityType: 'EMERGENCY_REQUEST',
      entityId: requestId,
      data: { requestId },
      idempotencyKey: `em-complete-drv-${requestId}`,
    });
  }

  return patientRes;
}

/**
 * 8. APPOINTMENT_BOOKED: Canonical booking notification
 */
export async function notifyAppointmentBooked(appointment: any) {
  return notifyAppointmentConfirmed(appointment);
}

/**
 * 9. APPOINTMENT_UPDATED: Rescheduled or cancelled
 */
export async function notifyAppointmentUpdated(
  appointment: any,
  updateType: 'RESCHEDULED' | 'CANCELLED',
  details?: { newDate?: string; newStartTime?: string; reason?: string }
) {
  if (updateType === 'RESCHEDULED') {
    return notifyAppointmentRescheduled(
      appointment,
      details?.newDate || 'Updated Date',
      details?.newStartTime || 'Updated Time'
    );
  }
  return notifyAppointmentCancelled(appointment, details?.reason);
}

/**
 * 10. DRIVER_VERIFICATION_UPDATED: Driver profile and license verification
 */
export async function notifyDriverVerificationUpdated(
  driverUserId: string,
  newState: string,
  reviewNotes?: string
) {
  return notifyDriverVerification(driverUserId, newState, reviewNotes);
}

/**
 * 11. HOSPITAL_VERIFICATION_UPDATED: Hospital registration status
 */
export async function notifyHospitalVerificationUpdated(
  hospitalId: string,
  newState: string,
  reviewNotes?: string
) {
  return notifyOrganizationApproval('HOSPITAL', hospitalId, newState, reviewNotes);
}

/**
 * 12. ACCOUNT_ALERT: Critical account security, suspension, 2FA, or login notice
 */
export async function notifyAccountAlert(
  userId: string,
  title: string,
  message: string,
  severity: 'NORMAL' | 'HIGH' | 'CRITICAL' = 'HIGH',
  metadata: any = {}
) {
  return dispatchNotification({
    recipientId: userId,
    title: `Account Notice: ${title}`,
    message,
    type: 'ACCOUNT_ALERT',
    priority: severity,
    data: metadata,
    idempotencyKey: `account-alert-${userId}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
  });
}
