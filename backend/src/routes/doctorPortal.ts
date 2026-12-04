import { Router, Response } from 'express';
import { Role, AppointmentStatus } from '@prisma/client';
import prisma from '../db';
import { authenticate, AuthRequest, authorize } from '../middleware/auth';
import { rateLimiter } from '../middleware/rateLimiter';
import { getIO } from '../socket';
import { getTodayDateStringIST, isSlotInPastIST } from '../utils/localization';
import { dispatchNotification } from '../services/notificationService';

const router = Router();

// Protect all Doctor Portal endpoints with JWT authentication and Role authorization
router.use(authenticate);
router.use(authorize([Role.DOCTOR, Role.SUPER_ADMIN]));

/**
 * Resolves the Doctor record linked to the authenticated user.
 */
async function resolveDoctor(req: AuthRequest): Promise<any> {
  if (!req.user) return null;

  // 1. Direct doctorId claim from token
  if (req.user.doctorId) {
    const doc = await prisma.doctor.findUnique({
      where: { id: req.user.doctorId },
      include: {
        hospital: {
          select: { id: true, name: true, address: true, city: true, contactNumber: true, verificationState: true },
        },
        affiliations: true,
      },
    });
    if (doc) return doc;
  }

  // 2. Query by userId
  const docByUser = await prisma.doctor.findFirst({
    where: { userId: req.user.id },
    include: {
      hospital: {
        select: { id: true, name: true, address: true, city: true, contactNumber: true, verificationState: true },
      },
      affiliations: true,
    },
  });
  if (docByUser) return docByUser;

  // 3. Fallback for SUPER_ADMIN inspecting portal
  if (req.user.role === Role.SUPER_ADMIN) {
    const firstDoc = await prisma.doctor.findFirst({
      include: {
        hospital: {
          select: { id: true, name: true, address: true, city: true, contactNumber: true, verificationState: true },
        },
        affiliations: true,
      },
    });
    return firstDoc;
  }

  return null;
}

// ============================================================================
// 1. DOCTOR PROFILE & AVAILABILITY
// ============================================================================

// GET /api/v1/doctor/profile - Full professional profile & verification status
router.get('/profile', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found for authenticated user.' });
    }

    const affiliations = await prisma.hospitalDoctor.findMany({
      where: { doctorId: doctor.id },
    });

    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { id: true, name: true, email: true, phone: true, isEmailVerified: true, isPhoneVerified: true },
    });

    return res.json({
      success: true,
      status: 'success',
      doctor: {
        ...doctor,
        user,
        affiliations,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to fetch doctor profile' });
  }
});

// PUT /api/v1/doctor/profile - Update professional credentials and practice details
router.put('/profile', rateLimiter(20, 60 * 1000), async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const {
      qualifications,
      experienceYears,
      consultationFee,
      languagesSpoken,
      clinicAddress,
      bio,
      designation,
      consultationTypes,
      registrationAuthority,
      publiclyListedContact,
    } = req.body;

    const languages = languagesSpoken !== undefined
      ? (Array.isArray(languagesSpoken) ? languagesSpoken : String(languagesSpoken).split(',').map((s) => s.trim()))
      : undefined;

    const types = consultationTypes !== undefined
      ? (Array.isArray(consultationTypes) ? consultationTypes : [String(consultationTypes)])
      : undefined;

    const updated = await prisma.doctor.update({
      where: { id: doctor.id },
      data: {
        ...(qualifications !== undefined && { qualifications: String(qualifications).trim() }),
        ...(experienceYears !== undefined && { experienceYears: parseInt(String(experienceYears), 10) }),
        ...(consultationFee !== undefined && { consultationFee: parseFloat(String(consultationFee)) }),
        ...(languages !== undefined && { languagesSpoken: languages }),
        ...(clinicAddress !== undefined && { clinicAddress: String(clinicAddress).trim() }),
        ...(bio !== undefined && { bio: String(bio).trim() }),
        ...(designation !== undefined && { designation: String(designation).trim() }),
        ...(types !== undefined && { consultationTypes: types }),
        ...(registrationAuthority !== undefined && { registrationAuthority: String(registrationAuthority).trim() }),
        ...(publiclyListedContact !== undefined && { publiclyListedContact: String(publiclyListedContact).trim() }),
      },
    });

    return res.json({
      status: 'success',
      message: 'Professional profile updated successfully.',
      doctor: updated,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to update profile' });
  }
});

// PUT /api/v1/doctor/availability - Toggle consultation availability and on-leave dates
router.put('/availability', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const { isAvailable, isActive, unavailableDates, defaultSlotDuration, bookingEnabled } = req.body;

    const updateData: any = {};
    if (isAvailable !== undefined) {
      updateData.isActive = Boolean(isAvailable);
      updateData.bookingEnabled = Boolean(isAvailable);
    }
    if (isActive !== undefined) updateData.isActive = Boolean(isActive);
    if (bookingEnabled !== undefined) updateData.bookingEnabled = Boolean(bookingEnabled);
    if (defaultSlotDuration !== undefined) updateData.defaultSlotDuration = parseInt(String(defaultSlotDuration), 10);
    if (unavailableDates !== undefined) {
      updateData.unavailableDates = Array.isArray(unavailableDates) ? unavailableDates : [];
    }

    const updated = await prisma.doctor.update({
      where: { id: doctor.id },
      data: updateData,
    });

    return res.json({
      success: true,
      status: 'success',
      message: 'Availability settings updated.',
      doctor: {
        ...updated,
        isAvailable: updated.isActive && updated.bookingEnabled,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to update availability' });
  }
});

// ============================================================================
// 2. DASHBOARD OVERVIEW & METRICS
// ============================================================================

// GET /api/v1/doctor/dashboard - Aggregated stats, today's schedule, and pending tasks
router.get('/dashboard', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const todayStr = getTodayDateStringIST();

    // 1. Fetch appointments for this doctor
    const allAppointments = await prisma.appointment.findMany({
      where: { doctorId: doctor.id },
      include: {
        slot: true,
        patient: { select: { id: true, name: true, phone: true, email: true } },
        hospital: { select: { id: true, name: true, address: true } },
        consultationRecord: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    // 2. Calculate KPI counts
    const todayAppointments = allAppointments.filter((a: any) => a.slot?.date === todayStr);
    const upcomingAppointments = allAppointments.filter(
      (a: any) =>
        a.slot?.date >= todayStr &&
        [AppointmentStatus.BOOKED, AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN].includes(a.status)
    );
    const pendingRequests = allAppointments.filter((a: any) => a.status === AppointmentStatus.BOOKED);
    const completedConsultations = allAppointments.filter((a: any) => a.status === AppointmentStatus.COMPLETED);
    const cancelledAppointments = allAppointments.filter((a: any) => a.status === AppointmentStatus.CANCELLED);

    // Unique patients count
    const uniquePatientIds = new Set(allAppointments.map((a: any) => a.patientId));

    // 3. Affiliations count
    const affiliations = await prisma.hospitalDoctor.findMany({
      where: { doctorId: doctor.id, affiliationStatus: 'APPROVED' },
    });

    // 4. Weekly volume breakdown (next 7 days)
    const weeklyOverview: { date: string; day: string; count: number; slots: number }[] = [];
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.now() + i * 86400000);
      const dStr = d.toISOString().split('T')[0];
      const count = allAppointments.filter((a: any) => a.slot?.date === dStr).length;
      const slotCount = await prisma.doctorSlot.count({
        where: { doctorId: doctor.id, date: dStr, isBlocked: false },
      });
      weeklyOverview.push({
        date: dStr,
        day: dayNames[d.getDay()],
        count,
        slots: slotCount,
      });
    }

    // 5. Active emergency notifications for doctor's hospitals matching specialty
    let emergencyAlerts: any[] = [];
    const affiliatedHospitalIds = affiliations.map((aff: any) => aff.hospitalId);
    if (affiliatedHospitalIds.length > 0) {
      const activeEmergencies = await prisma.emergencyRequest.findMany({
        where: {
          hospitalId: { in: affiliatedHospitalIds },
          status: { in: ['ACCEPTED', 'ARRIVING', 'PATIENT_PICKED_UP', 'AT_HOSPITAL'] },
        },
        include: {
          hospital: { select: { id: true, name: true } },
          patient: { select: { id: true, name: true } },
          ambulance: { select: { id: true, vehicleNumber: true, ambulanceType: true } },
        },
      });

      // Filter emergencies matching doctor's specialty (e.g. CARDIAC for Cardiology, TRAUMA for Orthopedics/Surgery)
      emergencyAlerts = activeEmergencies.filter((em: any) => {
        const spec = doctor.specialization.toLowerCase();
        const cat = (em.category || '').toLowerCase();
        if (spec.includes('cardio') && cat.includes('cardiac')) return true;
        if ((spec.includes('ortho') || spec.includes('surg') || spec.includes('trauma')) && cat.includes('trauma')) return true;
        if (spec.includes('pediatric') && (cat.includes('pregnancy') || cat.includes('pediatric'))) return true;
        if (spec.includes('general') || spec.includes('emergency')) return true;
        return false;
      });
    }

    return res.json({
      status: 'success',
      doctor: {
        id: doctor.id,
        name: doctor.name,
        specialization: doctor.specialization,
        qualifications: doctor.qualifications,
        verificationStatus: doctor.verificationStatus,
        registrationNumber: doctor.registrationNumber,
        isActive: doctor.isActive,
        bookingEnabled: doctor.bookingEnabled,
        consultationFee: doctor.consultationFee,
      },
      metrics: {
        todayTotal: todayAppointments.length,
        upcomingTotal: upcomingAppointments.length,
        pendingRequests: pendingRequests.length,
        completedTotal: completedConsultations.length,
        cancelledTotal: cancelledAppointments.length,
        totalPatients: uniquePatientIds.size,
        activeAffiliations: affiliations.length,
        emergencyAlertsCount: emergencyAlerts.length,
      },
      todaySchedule: todayAppointments.sort((a: any, b: any) => {
        const timeA = a.slot?.startTime || '00:00';
        const timeB = b.slot?.startTime || '00:00';
        return timeA.localeCompare(timeB);
      }),
      weeklyOverview,
      emergencyAlerts: emergencyAlerts.slice(0, 5),
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to load dashboard' });
  }
});

// ============================================================================
// 3. APPOINTMENT MANAGEMENT
// ============================================================================

// GET /api/v1/doctor/appointments - List doctor's appointments with filters
router.get('/appointments', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const { date, status, search, hospitalId } = req.query;

    const whereClause: any = { doctorId: doctor.id };

    if (status && Object.values(AppointmentStatus).includes(status as any)) {
      whereClause.status = status;
    }
    if (hospitalId) {
      whereClause.hospitalId = hospitalId;
    }

    let appointments = await prisma.appointment.findMany({
      where: whereClause,
      include: {
        slot: true,
        patient: {
          select: { id: true, name: true, phone: true, email: true },
        },
        hospital: {
          select: { id: true, name: true, address: true, contactNumber: true },
        },
        consultationRecord: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (date) {
      const targetDate = date === 'today' ? getTodayDateStringIST() : String(date);
      appointments = appointments.filter((a: any) => a.slot?.date === targetDate);
    }

    if (search) {
      const q = String(search).trim().toLowerCase();
      appointments = appointments.filter((a: any) => {
        const pName = (a.patient?.name || '').toLowerCase();
        const pPhone = (a.patient?.phone || '').toLowerCase();
        const token = ((a as any).tokenString || '').toLowerCase();
        return pName.includes(q) || pPhone.includes(q) || token.includes(q);
      });
    }

    return res.json({
      status: 'success',
      count: appointments.length,
      appointments,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to fetch appointments' });
  }
});

// PUT /api/v1/doctor/appointments/:id/status - Doctor updates appointment status
router.put('/appointments/:id/status', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const { id } = req.params;
    const { status, reason, notes } = req.body;

    if (!status || !Object.values(AppointmentStatus).includes(status)) {
      return res.status(400).json({ status: 'fail', message: 'Valid appointment status is required.' });
    }

    const appointment = await prisma.appointment.findUnique({
      where: { id },
      include: { slot: true, patient: true, hospital: true },
    });

    if (!appointment) {
      return res.status(404).json({ status: 'fail', message: 'Appointment not found.' });
    }

    if (appointment.doctorId !== doctor.id && req.user!.role !== Role.SUPER_ADMIN) {
      return res.status(403).json({ status: 'fail', message: 'Forbidden: You cannot modify appointments for another doctor.' });
    }

    const previousStatus = appointment.status;

    // Concurrency / state transition validation
    if (previousStatus === AppointmentStatus.COMPLETED && status !== AppointmentStatus.COMPLETED) {
      return res.status(400).json({ status: 'fail', message: 'Completed appointments cannot change status.' });
    }

    const updateData: any = { status };
    if (status === AppointmentStatus.CONFIRMED && !appointment.confirmedAt) {
      updateData.confirmedAt = new Date();
    } else if (status === AppointmentStatus.CHECKED_IN && !appointment.checkedInAt) {
      updateData.checkedInAt = new Date();
    } else if (status === AppointmentStatus.COMPLETED && !appointment.completedAt) {
      updateData.completedAt = new Date();
    } else if (status === AppointmentStatus.CANCELLED) {
      updateData.cancellationReason = reason || notes || 'Cancelled by doctor';
      // Reclaim capacity on cancellation
      if (previousStatus !== AppointmentStatus.CANCELLED && appointment.slot && appointment.slot.bookedCount > 0) {
        await prisma.doctorSlot.update({
          where: { id: appointment.slotId },
          data: { bookedCount: { decrement: 1 } },
        });
      }
    } else if (status === AppointmentStatus.NO_SHOW) {
      if (previousStatus !== AppointmentStatus.NO_SHOW && appointment.slot && appointment.slot.bookedCount > 0) {
        await prisma.doctorSlot.update({
          where: { id: appointment.slotId },
          data: { bookedCount: { decrement: 1 } },
        });
      }
    }

    const updated = await prisma.appointment.update({
      where: { id },
      data: updateData,
      include: { slot: true, patient: true, hospital: true },
    });

    // Record immutable audit log
    await prisma.appointmentAuditLog.create({
      data: {
        appointmentId: appointment.id,
        hospitalId: appointment.hospitalId,
        doctorId: doctor.id,
        patientId: appointment.patientId,
        action: 'STATUS_UPDATED',
        previousStatus,
        newStatus: status,
        actorId: req.user!.id,
        actorRole: Role.DOCTOR,
        actorName: doctor.name,
        reason: reason || notes || `Doctor updated appointment to ${status}`,
      },
    });

    // Socket & Centralized Notifications
    const io = getIO();
    if (io) {
      io.to(`patient:${appointment.patientId}`).emit('appointment:status_update', {
        appointmentId: appointment.id,
        status,
        doctorName: doctor.name,
        tokenNumber: appointment.tokenNumber,
        tokenString: (appointment as any).tokenString,
      });
    }

    // Push notification to patient
    if (status === AppointmentStatus.CONFIRMED) {
      await dispatchNotification({
        recipientId: appointment.patientId,
        title: 'Appointment Confirmed by Doctor',
        message: `Your appointment with ${doctor.name} on ${appointment.slot?.date || 'scheduled date'} at ${appointment.slot?.startTime || 'scheduled time'} has been confirmed. Token #${appointment.tokenNumber}.`,
        type: 'APPOINTMENT_CONFIRMED',
        priority: 'HIGH',
        entityType: 'APPOINTMENT',
        entityId: appointment.id,
      });
    } else if (status === AppointmentStatus.CANCELLED) {
      await dispatchNotification({
        recipientId: appointment.patientId,
        title: 'Appointment Cancelled by Doctor',
        message: `Your appointment with ${doctor.name} on ${appointment.slot?.date || 'scheduled date'} was cancelled: ${updateData.cancellationReason}.`,
        type: 'APPOINTMENT_CANCELLED',
        priority: 'HIGH',
        entityType: 'APPOINTMENT',
        entityId: appointment.id,
      });
    }

    return res.json({
      success: true,
      status: 'success',
      message: `Appointment successfully updated to ${status}.`,
      appointment: updated,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to update appointment status' });
  }
});

// POST /api/v1/doctor/slots - Doctor creates available consultation slots
router.post('/slots', rateLimiter(20, 60 * 1000), async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const {
      date,
      startTime,
      endTime,
      maxPatients = 5,
      slotDurationMinutes = 15,
      batch,
      startDate,
      endDate,
      daysOfWeek = [1, 2, 3, 4, 5], // Mon-Fri default
      slotTimes = [
        { start: '09:00', end: '10:00' },
        { start: '10:30', end: '11:30' },
        { start: '14:00', end: '15:00' },
        { start: '15:30', end: '16:30' },
      ],
    } = req.body;

    const createdSlots: any[] = [];

    if (batch && startDate && endDate) {
      // Batch slot generation
      const start = new Date(startDate);
      const end = new Date(endDate);
      const current = new Date(start);

      while (current <= end) {
        const dayOfWeek = current.getDay();
        if (daysOfWeek.includes(dayOfWeek)) {
          const dateStr = current.toISOString().split('T')[0];

          for (const st of slotTimes) {
            try {
              const slot = await prisma.doctorSlot.create({
                data: {
                  doctorId: doctor.id,
                  date: dateStr,
                  startTime: st.start,
                  endTime: st.end,
                  maxPatients: parseInt(String(maxPatients), 10) || 5,
                  slotDurationMinutes: parseInt(String(slotDurationMinutes), 10) || 15,
                  bookedCount: 0,
                  isBlocked: false,
                },
              });
              createdSlots.push(slot);
            } catch {
              // Ignore duplicate slot collisions
            }
          }
        }
        current.setDate(current.getDate() + 1);
      }
    } else {
      // Single slot creation
      if (!date || !startTime || !endTime) {
        return res.status(400).json({ status: 'fail', message: 'date, startTime, and endTime are required for slot creation.' });
      }

      if (isSlotInPastIST(date, startTime)) {
        return res.status(400).json({ status: 'fail', message: 'Cannot create slots in the past.' });
      }

      const slot = await prisma.doctorSlot.create({
        data: {
          doctorId: doctor.id,
          date: String(date).trim(),
          startTime: String(startTime).trim(),
          endTime: String(endTime).trim(),
          maxPatients: parseInt(String(maxPatients), 10) || 5,
          slotDurationMinutes: parseInt(String(slotDurationMinutes), 10) || 15,
          bookedCount: 0,
          isBlocked: false,
        },
      });
      createdSlots.push(slot);
    }

    return res.status(201).json({
      status: 'success',
      message: `Successfully created ${createdSlots.length} consultation slot(s).`,
      count: createdSlots.length,
      slots: createdSlots,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to create slots' });
  }
});

// DELETE /api/v1/doctor/slots/:id - Doctor blocks or deletes a slot
router.delete('/slots/:id', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const { id } = req.params;
    const { reason = 'Blocked by doctor' } = req.body || {};

    const slot = await prisma.doctorSlot.findUnique({
      where: { id },
    });

    if (!slot || slot.doctorId !== doctor.id) {
      return res.status(404).json({ status: 'fail', message: 'Slot not found or unauthorized.' });
    }

    if (slot.bookedCount > 0) {
      // Slot has active bookings: safely block instead of deleting
      const updated = await prisma.doctorSlot.update({
        where: { id },
        data: { isBlocked: true, blockedReason: String(reason) },
      });
      return res.json({
        status: 'success',
        message: 'Slot has existing bookings and has been blocked for new appointments.',
        slot: updated,
      });
    }

    await prisma.doctorSlot.update({
      where: { id },
      data: { isBlocked: true, blockedReason: String(reason) },
    });

    return res.json({
      status: 'success',
      message: 'Consultation slot successfully blocked/removed.',
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to remove slot' });
  }
});

// ============================================================================
// 4. PATIENT MANAGEMENT & CLINICAL CONSULTATION RECORDS
// ============================================================================

// GET /api/v1/doctor/patients - List distinct patients assigned to this doctor
router.get('/patients', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const appointments = await prisma.appointment.findMany({
      where: { doctorId: doctor.id },
      include: {
        patient: {
          select: { id: true, name: true, phone: true, email: true },
        },
        slot: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const patientMap = new Map<string, any>();

    for (const appt of appointments) {
      if (!appt.patient) continue;
      const pid = appt.patientId;
      if (!patientMap.has(pid)) {
        const profile = await prisma.patientProfile.findUnique({ where: { userId: pid } });
        patientMap.set(pid, {
          id: pid,
          name: appt.patient.name,
          email: appt.patient.email,
          phone: appt.patient.phone,
          bloodGroup: profile?.bloodGroup || 'UNKNOWN',
          allergies: profile?.allergies || 'None recorded',
          totalVisits: 1,
          lastVisitDate: appt.slot?.date || appt.createdAt.toISOString().split('T')[0],
          lastVisitStatus: appt.status,
          nextAppointmentDate: appt.slot?.date >= getTodayDateStringIST() ? appt.slot?.date : null,
        });
      } else {
        const existing = patientMap.get(pid);
        existing.totalVisits += 1;
        if (!existing.nextAppointmentDate && appt.slot?.date >= getTodayDateStringIST()) {
          existing.nextAppointmentDate = appt.slot?.date;
        }
      }
    }

    const patientList = Array.from(patientMap.values());
    return res.json({
      status: 'success',
      count: patientList.length,
      patients: patientList,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to fetch patients' });
  }
});

// GET /api/v1/doctor/patients/:patientId - View authorized patient medical record
router.get('/patients/:patientId', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const { patientId } = req.params;

    // RBAC & Tenancy Enforcement: Ensure the patient has a relationship with this doctor
    const hasAppointment = await prisma.appointment.findFirst({
      where: { doctorId: doctor.id, patientId },
    });

    if (!hasAppointment && req.user!.role !== Role.SUPER_ADMIN) {
      return res.status(403).json({
        status: 'fail',
        code: 'UNAUTHORIZED_PATIENT_ACCESS',
        message: 'Forbidden: You are not authorized to access medical records of patients outside your care.',
      });
    }

    // 1. Fetch patient identity & medical profile
    const patientUser = await prisma.user.findUnique({
      where: { id: patientId },
      select: { id: true, name: true, phone: true, email: true },
    });

    if (!patientUser) {
      return res.status(404).json({ status: 'fail', message: 'Patient record not found.' });
    }

    const profile = await prisma.patientProfile.findUnique({
      where: { userId: patientId },
    });

    // 2. Fetch past consultations with this doctor
    const pastConsultations = await prisma.consultationRecord.findMany({
      where: { patientId, doctorId: doctor.id },
      include: {
        appointment: { select: { id: true, status: true, tokenString: true, createdAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // 3. Fetch past appointments with this doctor
    const appointments = await prisma.appointment.findMany({
      where: { patientId, doctorId: doctor.id },
      include: { slot: true },
      orderBy: { createdAt: 'desc' },
    });

    // 4. Record immutable audit log for Medical Record Access (DPDP Act 2023 Compliance)
    await prisma.medicalRecordAccessAuditLog.create({
      data: {
        patientId,
        doctorId: doctor.id,
        recordType: 'PROFILE',
        action: 'VIEW',
        reason: 'Authorized clinical consultation review',
        ipAddress: req.ip || null,
      },
    });

    return res.json({
      success: true,
      status: 'success',
      accessAuditRecorded: true,
      patient: {
        ...patientUser,
        medicalProfile: profile ? {
          bloodGroup: profile.bloodGroup,
          bloodGroupProvenance: profile.bloodGroupProvenance,
          allergies: profile.allergies,
          medicalConditions: profile.medicalConditions,
          currentMedications: profile.currentMedications,
          emergencyContactName: profile.emergencyContactName,
          emergencyContactPhone: profile.emergencyContactPhone,
          medicalNotes: profile.medicalNotes,
          organDonorStatus: profile.organDonorStatus,
        } : null,
        consultationHistory: pastConsultations,
        appointments,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to fetch patient chart' });
  }
});

// POST /api/v1/doctor/consultations - Add consultation notes, diagnosis, and prescription
router.post('/consultations', rateLimiter(30, 60 * 1000), async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const {
      appointmentId,
      patientId,
      diagnosis,
      clinicalNotes,
      symptoms,
      vitals,
      prescriptions,
      followUpDate,
      followUpNotes,
      isEmergency = false,
    } = req.body;

    if (!patientId) {
      return res.status(400).json({ status: 'fail', message: 'patientId is required for consultation record.' });
    }

    if (!diagnosis || typeof diagnosis !== 'string' || diagnosis.trim().length < 2) {
      return res.status(400).json({ status: 'fail', message: 'Clinical diagnosis is required.' });
    }

    // Verify appointment or active care relationship
    let appointment: any = null;
    if (appointmentId) {
      appointment = await prisma.appointment.findUnique({
        where: { id: appointmentId },
        include: { slot: true },
      });

      if (!appointment || (appointment.doctorId !== doctor.id && req.user!.role !== Role.SUPER_ADMIN)) {
        return res.status(403).json({ status: 'fail', message: 'Forbidden: Appointment does not belong to this doctor.' });
      }
      if (patientId && appointment.patientId !== patientId) {
        return res.status(403).json({
          status: 'fail',
          message: 'Forbidden: Appointment does not belong to the specified patient.',
        });
      }
    } else if (req.user!.role !== Role.SUPER_ADMIN) {
      const allowedHospitalIds = Array.from(
        new Set([
          doctor.hospitalId,
          ...((doctor.affiliations || [])
            .filter((a: any) => a.affiliationStatus === 'APPROVED')
            .map((a: any) => a.hospitalId)),
        ].filter(Boolean))
      ) as string[];
      const [existingAppt, existingConsult, activeEmergency] = await Promise.all([
        prisma.appointment.findFirst({ where: { patientId, doctorId: doctor.id } }),
        prisma.consultationRecord.findFirst({ where: { patientId, doctorId: doctor.id } }),
        allowedHospitalIds.length > 0
          ? prisma.emergencyRequest.findFirst({
              where: { patientId, hospitalId: { in: allowedHospitalIds } },
            })
          : null,
      ]);
      if (!existingAppt && !existingConsult && !activeEmergency) {
        return res.status(403).json({
          status: 'fail',
          message: 'Forbidden: You can only record consultations for patients with an authorized care relationship.',
        });
      }
    }

    const consultation = await prisma.$transaction(async (tx) => {
      // 1. Create the consultation record
      const record = await tx.consultationRecord.create({
        data: {
          appointmentId: appointmentId || null,
          doctorId: doctor.id,
          patientId,
          hospitalId: appointment?.hospitalId || doctor.hospitalId,
          diagnosis: diagnosis.trim(),
          clinicalNotes: clinicalNotes ? String(clinicalNotes).trim() : null,
          symptoms: symptoms ? String(symptoms).trim() : null,
          vitals: vitals ? (vitals as any) : undefined,
          prescriptions: Array.isArray(prescriptions) ? (prescriptions as any) : undefined,
          followUpDate: followUpDate ? new Date(followUpDate) : null,
          followUpNotes: followUpNotes ? String(followUpNotes).trim() : null,
          isEmergency: Boolean(isEmergency),
        },
      });

      // 2. Mark appointment as COMPLETED if linked
      if (appointmentId) {
        await tx.appointment.update({
          where: { id: appointmentId },
          data: {
            status: AppointmentStatus.COMPLETED,
            completedAt: new Date(),
          },
        });

        // 3. Persist audit log
        await tx.appointmentAuditLog.create({
          data: {
            appointmentId,
            hospitalId: appointment.hospitalId,
            doctorId: doctor.id,
            patientId,
            action: 'COMPLETED',
            previousStatus: appointment.status,
            newStatus: AppointmentStatus.COMPLETED,
            actorId: req.user!.id,
            actorRole: Role.DOCTOR,
            actorName: doctor.name,
            reason: `Consultation completed with clinical notes. Diagnosis: ${diagnosis.trim()}`,
          },
        });
      }

      // 4. Record medical record modification audit log
      await tx.medicalRecordAccessAuditLog.create({
        data: {
          patientId,
          doctorId: doctor.id,
          recordType: 'CONSULTATION',
          recordId: record.id,
          action: 'CREATE',
          reason: 'Clinical consultation recorded by doctor',
          ipAddress: req.ip || null,
        },
      });

      return record;
    });

    // Notify patient in real-time
    const io = getIO();
    if (io) {
      io.to(`patient:${patientId}`).emit('consultation:completed', {
        consultationId: consultation.id,
        appointmentId,
        doctorName: doctor.name,
        diagnosis: consultation.diagnosis,
        prescriptionsCount: Array.isArray(prescriptions) ? prescriptions.length : 0,
        followUpDate: consultation.followUpDate,
      });
    }

    await dispatchNotification({
      recipientId: patientId,
      title: 'Consultation Summary Available',
      message: `Your consultation with ${doctor.name} is complete. Diagnosis: ${diagnosis.trim()}. Follow-up instructions are now viewable.`,
      type: 'CONSULTATION_COMPLETED',
      priority: 'HIGH',
      entityType: 'APPOINTMENT',
      entityId: appointmentId || consultation.id,
    });

    return res.status(201).json({
      status: 'success',
      message: 'Consultation notes and prescription recorded successfully.',
      consultation,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to record consultation' });
  }
});

// GET /api/v1/doctor/consultations/:appointmentId - Retrieve consultation notes
router.get('/consultations/:appointmentId', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const { appointmentId } = req.params;

    const consultation = await prisma.consultationRecord.findUnique({
      where: { appointmentId },
      include: {
        patient: { select: { id: true, name: true, phone: true, email: true } },
        appointment: { select: { id: true, status: true, tokenString: true } },
      },
    });

    if (!consultation) {
      return res.status(404).json({ status: 'fail', message: 'No consultation notes found for this appointment.' });
    }

    if (consultation.doctorId !== doctor.id && req.user!.role !== Role.SUPER_ADMIN) {
      return res.status(403).json({ status: 'fail', message: 'Forbidden: Unauthorized consultation record access.' });
    }

    return res.json({
      status: 'success',
      consultation,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to fetch consultation notes' });
  }
});

// ============================================================================
// 5. HOSPITAL AFFILIATIONS
// ============================================================================

// GET /api/v1/doctor/affiliations - List all hospital affiliations
router.get('/affiliations', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const affiliations = await prisma.hospitalDoctor.findMany({
      where: { doctorId: doctor.id },
    });

    // Populate hospital details for each affiliation
    const enrichedAffiliations = await Promise.all(
      affiliations.map(async (aff: any) => {
        const hospital = await prisma.hospital.findUnique({
          where: { id: aff.hospitalId },
          select: { id: true, name: true, address: true, city: true, contactNumber: true, verificationState: true },
        });
        return {
          ...aff,
          hospital,
        };
      })
    );

    return res.json({
      status: 'success',
      count: enrichedAffiliations.length,
      affiliations: enrichedAffiliations,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to fetch affiliations' });
  }
});

// POST /api/v1/doctor/affiliations/request - Doctor requests affiliation with a hospital
router.post('/affiliations/request', rateLimiter(10, 60 * 1000), async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const { hospitalId, department, notes } = req.body;

    if (!hospitalId) {
      return res.status(400).json({ status: 'fail', message: 'hospitalId is required to request affiliation.' });
    }

    const hospital = await prisma.hospital.findUnique({
      where: { id: hospitalId },
    });

    if (!hospital) {
      return res.status(404).json({ status: 'fail', message: 'Target hospital not found in LifeLink directory.' });
    }

    // Check for existing affiliation
    const existing = await prisma.hospitalDoctor.findUnique({
      where: {
        hospitalId_doctorId: {
          hospitalId,
          doctorId: doctor.id,
        },
      },
    });

    if (existing) {
      if (existing.affiliationStatus === 'APPROVED') {
        return res.status(400).json({ status: 'fail', message: 'You are already affiliated with this hospital.' });
      }
      if (existing.affiliationStatus === 'PENDING') {
        return res.status(400).json({ status: 'fail', message: 'Affiliation request is already pending review by hospital administration.' });
      }
    }

    const affiliation = await prisma.hospitalDoctor.create({
      data: {
        hospitalId,
        doctorId: doctor.id,
        affiliationStatus: 'PENDING',
        affiliationSource: 'DOCTOR_REQUEST',
        department: department ? String(department).trim() : doctor.specialization,
        notes: notes ? String(notes).trim() : `Affiliation requested by Dr. ${doctor.name} (${doctor.specialization})`,
      },
    });

    // Notify hospital administrator
    if (hospital.adminUserId) {
      await dispatchNotification({
        recipientId: hospital.adminUserId,
        title: 'New Doctor Affiliation Request',
        message: `Dr. ${doctor.name} (${doctor.specialization}, Reg #${doctor.registrationNumber}) has requested affiliation with ${hospital.name}.`,
        type: 'DOCTOR_AFFILIATION_REQUEST',
        priority: 'NORMAL',
        entityType: 'HOSPITAL',
        entityId: hospital.id,
      });
    }

    return res.status(201).json({
      status: 'success',
      message: `Affiliation request submitted to ${hospital.name}. Status is pending administrator approval.`,
      affiliation: {
        ...affiliation,
        hospital: {
          id: hospital.id,
          name: hospital.name,
          address: hospital.address,
        },
      },
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to request affiliation' });
  }
});

// DELETE /api/v1/doctor/affiliations/:id - Doctor withdraws affiliation
router.delete('/affiliations/:id', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const { id } = req.params;

    const affiliation = await prisma.hospitalDoctor.findUnique({
      where: { id },
    });

    if (!affiliation || affiliation.doctorId !== doctor.id) {
      return res.status(404).json({ status: 'fail', message: 'Affiliation record not found or unauthorized.' });
    }

    // Update status to SUSPENDED / WITHDRAWN
    await prisma.hospitalDoctor.update({
      where: { id },
      data: { affiliationStatus: 'SUSPENDED' },
    });

    return res.json({
      status: 'success',
      message: 'Hospital affiliation has been withdrawn.',
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to remove affiliation' });
  }
});

// ============================================================================
// 6. EMERGENCY ON-CALL & CASE NOTIFICATIONS
// ============================================================================

// GET /api/v1/doctor/emergency-cases - Inbound active emergency cases matching doctor's specialty
router.get('/emergency-cases', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const affiliations = await prisma.hospitalDoctor.findMany({
      where: { doctorId: doctor.id, affiliationStatus: 'APPROVED' },
    });

    const hospitalIds = affiliations.map((aff: any) => aff.hospitalId);
    if (doctor.hospitalId && !hospitalIds.includes(doctor.hospitalId)) {
      hospitalIds.push(doctor.hospitalId);
    }

    // Expand known hospital/facility aliases (GMCH & Mayo)
    if (hospitalIds.includes('fac-gmch-nagpur') && !hospitalIds.includes('hosp-gmch-nagpur')) {
      hospitalIds.push('hosp-gmch-nagpur');
    }
    if (hospitalIds.includes('hosp-gmch-nagpur') && !hospitalIds.includes('fac-gmch-nagpur')) {
      hospitalIds.push('fac-gmch-nagpur');
    }
    if (hospitalIds.includes('fac-iggmc-mayo-nagpur') && !hospitalIds.includes('hosp-mayo-nagpur')) {
      hospitalIds.push('hosp-mayo-nagpur');
    }
    if (hospitalIds.includes('hosp-mayo-nagpur') && !hospitalIds.includes('fac-iggmc-mayo-nagpur')) {
      hospitalIds.push('fac-iggmc-mayo-nagpur');
    }

    if (hospitalIds.length === 0) {
      return res.json({ status: 'success', count: 0, emergencyCases: [] });
    }

    const activeEmergencies = await prisma.emergencyRequest.findMany({
      where: {
        hospitalId: { in: hospitalIds },
        status: { in: ['ACCEPTED', 'ARRIVING', 'PATIENT_PICKED_UP', 'AT_HOSPITAL'] },
      },
      include: {
        hospital: { select: { id: true, name: true, address: true } },
        patient: { select: { id: true, name: true, phone: true } },
        ambulance: { select: { id: true, vehicleNumber: true, ambulanceType: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Specialty matching filter
    const matchedEmergencies = activeEmergencies.filter((em: any) => {
      const spec = doctor.specialization.toLowerCase();
      const cat = (em.category || '').toLowerCase();
      if (spec.includes('cardio') && cat.includes('cardiac')) return true;
      if ((spec.includes('ortho') || spec.includes('surg') || spec.includes('trauma')) && cat.includes('trauma')) return true;
      if (spec.includes('pediatric') && (cat.includes('pregnancy') || cat.includes('pediatric'))) return true;
      if (spec.includes('general') || spec.includes('emergency')) return true;
      return false;
    });

    return res.json({
      status: 'success',
      count: matchedEmergencies.length,
      emergencyCases: matchedEmergencies,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to fetch emergency cases' });
  }
});

// POST /api/v1/doctor/emergency-cases/:id/acknowledge - Doctor acknowledges on-call standby
router.post('/emergency-cases/:id/acknowledge', async (req: AuthRequest, res: Response) => {
  try {
    const doctor = await resolveDoctor(req);
    if (!doctor) {
      return res.status(404).json({ status: 'fail', message: 'Doctor profile not found.' });
    }

    const { id } = req.params;
    const { etaMinutes = 10, notes } = req.body;

    const emergency = await prisma.emergencyRequest.findUnique({
      where: { id },
      include: { hospital: true },
    });

    if (!emergency) {
      return res.status(404).json({ status: 'fail', message: 'Emergency case not found.' });
    }

    if (req.user!.role !== Role.SUPER_ADMIN) {
      const allowedHospitalIds = new Set<string>(
        [
          doctor.hospitalId,
          ...((doctor.affiliations || [])
            .filter((a: any) => a.affiliationStatus === 'APPROVED')
            .map((a: any) => a.hospitalId)),
        ].filter(Boolean)
      );
      if (!emergency.hospitalId || !allowedHospitalIds.has(emergency.hospitalId)) {
        return res.status(403).json({
          status: 'fail',
          message: 'Forbidden: You are not affiliated with the hospital assigned to this emergency case.',
        });
      }
    }

    // Socket notification to hospital ER team
    const io = getIO();
    if (io && emergency.hospitalId) {
      io.to(`hospital:${emergency.hospitalId}`).emit('emergency:doctor_acknowledged', {
        requestId: emergency.id,
        doctorId: doctor.id,
        doctorName: doctor.name,
        specialization: doctor.specialization,
        etaMinutes,
        notes: notes || `Specialist standby confirmed for ${emergency.category || 'Emergency'} case`,
      });
    }

    return res.json({
      success: true,
      status: 'success',
      emergencyCaseId: emergency.id,
      message: `Emergency standby acknowledged. Hospital ER team has been notified.`,
      acknowledgedCase: {
        id: emergency.id,
        category: emergency.category,
        doctorName: doctor.name,
        specialization: doctor.specialization,
        etaMinutes,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to acknowledge emergency' });
  }
});

// ============================================================================
// 7. NOTIFICATIONS
// ============================================================================

// GET /api/v1/doctor/notifications - Doctor-scoped notifications
router.get('/notifications', async (req: AuthRequest, res: Response) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { recipientId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const unreadCount = notifications.filter((n: any) => !n.isRead).length;

    return res.json({
      status: 'success',
      unreadCount,
      count: notifications.length,
      notifications,
    });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to fetch notifications' });
  }
});

// PUT /api/v1/doctor/notifications/:id/read - Mark notification as read
router.put('/notifications/:id/read', async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    const notif = await prisma.notification.findUnique({
      where: { id },
    });

    if (!notif || notif.recipientId !== req.user!.id) {
      return res.status(404).json({ status: 'fail', message: 'Notification not found.' });
    }

    const updated = await prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
    });

    return res.json({ status: 'success', notification: updated });
  } catch (error: any) {
    return res.status(500).json({ status: 'error', message: error.message || 'Failed to mark notification read' });
  }
});

export default router;
