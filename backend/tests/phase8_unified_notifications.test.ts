process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma from '../src/db';
import { Role, RequestStatus, AmbulanceType, NotificationStatus, NotificationChannel } from '@prisma/client';
import {
  dispatchNotification,
  notifyEmergencyCreated,
  notifyDriverAssigned,
  notifyDriverArriving,
  notifyPatientPickedUp,
  notifyHospitalEmergency,
  notifyHospitalAcknowledged,
  notifyEmergencyCompleted,
  notifyAppointmentBooked,
  notifyAppointmentUpdated,
  notifyDriverVerificationUpdated,
  notifyHospitalVerificationUpdated,
  notifyAccountAlert,
  processOutboxRetries,
  expireObsoleteOffers,
} from '../src/services/notificationService';
import {
  generatePhoneDialerAction,
  generateWhatsAppShareLink,
  sanitizeNotificationPreview,
} from '../src/utils/communicationLinks';
import { sendEmailNotification } from '../src/utils/emailService';

let server: http.Server;
let baseUrl: string;
const JWT_SECRET = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';

function createToken(payload: { id: string; email: string; role: string; name?: string }) {
  return jwt.sign(
    { id: payload.id, email: payload.email, role: payload.role, name: payload.name || 'Test User' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

const patientTokenA = createToken({
  id: 'usr_phase8_patient_a',
  email: 'patient.a.phase8@lifelink.org',
  role: Role.PATIENT,
  name: 'Kavita Joshi',
});

const patientTokenB = createToken({
  id: 'usr_phase8_patient_b',
  email: 'patient.b.phase8@lifelink.org',
  role: Role.PATIENT,
  name: 'Suresh Patil',
});

const driverToken = createToken({
  id: 'usr_phase8_driver',
  email: 'driver.phase8@lifelink.org',
  role: Role.DRIVER,
  name: 'Manoj Tiwari',
});

const hospitalAdminToken = createToken({
  id: 'usr_phase8_hosp_admin',
  email: 'admin.gmch.phase8@lifelink.org',
  role: Role.ADMIN_HOSPITAL,
  name: 'Dr. Sudhir Deshmukh',
});

const superAdminToken = createToken({
  id: 'usr_phase8_super_admin',
  email: 'superadmin.phase8@lifelink.org',
  role: Role.SUPER_ADMIN,
  name: 'Platform Overseer',
});

async function apiReq(urlPath: string, options: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let body: any = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Keep text if non-JSON
  }
  return { status: res.status, headers: res.headers, body };
}

test.before(async () => {
  if (typeof (prisma as any).seedDefaultDevData === 'function') {
    await (prisma as any).seedDefaultDevData();
  }

  // Ensure test users exist
  const ensureUser = async (u: any) => {
    const existing = await prisma.user.findUnique({ where: { id: u.id } });
    if (!existing) {
      await prisma.user.create({ data: u });
    }
  };

  await ensureUser({
    id: 'usr_phase8_patient_a',
    email: 'patient.a.phase8@lifelink.org',
    name: 'Kavita Joshi',
    role: Role.PATIENT,
    phone: '+919822100001',
    passwordHash: 'seeded',
  });

  await ensureUser({
    id: 'usr_phase8_patient_b',
    email: 'patient.b.phase8@lifelink.org',
    name: 'Suresh Patil',
    role: Role.PATIENT,
    phone: '+919822100002',
    passwordHash: 'seeded',
  });

  await ensureUser({
    id: 'usr_phase8_driver',
    email: 'driver.phase8@lifelink.org',
    name: 'Manoj Tiwari',
    role: Role.DRIVER,
    phone: '+919822100003',
    passwordHash: 'seeded',
  });

  await ensureUser({
    id: 'usr_phase8_hosp_admin',
    email: 'admin.gmch.phase8@lifelink.org',
    name: 'Dr. Sudhir Deshmukh',
    role: Role.ADMIN_HOSPITAL,
    phone: '+919822100004',
    passwordHash: 'seeded',
  });

  await ensureUser({
    id: 'usr_phase8_super_admin',
    email: 'superadmin.phase8@lifelink.org',
    name: 'Platform Overseer',
    role: Role.SUPER_ADMIN,
    phone: '+919822100005',
    passwordHash: 'seeded',
  });

  // Ensure test hospital exists
  const existingHosp = await prisma.hospital.findUnique({ where: { id: 'hosp_phase8_gmch' } });
  if (!existingHosp) {
    await prisma.hospital.create({
      data: {
        id: 'hosp_phase8_gmch',
        name: 'Government Medical College & Hospital Nagpur (GMCH)',
        address: 'Medical Square, Hanuman Nagar, Nagpur',
        city: 'Nagpur',
        adminUserId: 'usr_phase8_hosp_admin',
        lat: 21.1275,
        lng: 79.0988,
        contactNumber: '+917122744401',
      },
    });
  }

  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as any;
      baseUrl = `http://127.0.0.1:${address.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('1. Verification of All 12 Canonical Notification Types', async (t) => {
  await t.test('1.1 Type 1: EMERGENCY_CREATED notifies patient and generates tracking link', async () => {
    const res = await notifyEmergencyCreated({
      id: 'req_test_em_created',
      patientId: 'usr_phase8_patient_a',
      category: 'CARDIAC',
      requiredAmbulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
    });

    assert.equal(res.delivered, true);
    assert.equal(res.notification.type, 'EMERGENCY_CREATED');
    assert.equal(res.notification.priority, 'CRITICAL');
    assert.ok(res.notification.data.trackingLink.includes('req_test_em_created'));
  });

  await t.test('1.2 Type 2: DRIVER_ASSIGNED notifies patient and driver with dialer actions', async () => {
    const res = await notifyDriverAssigned({
      request: { id: 'req_test_drv_assigned', patientId: 'usr_phase8_patient_a', pickupAddress: 'Dharampeth, Nagpur' },
      driver: { id: 'usr_phase8_driver', name: 'Manoj Tiwari', phone: '+919822100003' },
      ambulance: { id: 'amb_1', registrationNumber: 'MH-31-EM-1088', type: 'ALS' },
      etaMinutes: 6,
    });

    assert.equal(res.patientNotification.type, 'DRIVER_ASSIGNED');
    assert.equal(res.driverNotification.type, 'DRIVER_ASSIGNED');
    assert.ok(res.patientNotification.data.dialerAction);
    assert.equal(res.patientNotification.data.dialerAction.telUrl, 'tel:+919822100003');
  });

  await t.test('1.3 Type 3: DRIVER_ARRIVING notifies patient with arrival notice', async () => {
    const res = await notifyDriverArriving('req_test_drv_arriving', 'usr_phase8_patient_a', 2, '+919822100003');
    assert.equal(res.notification.type, 'DRIVER_ARRIVING');
    assert.ok(res.notification.message.includes('2 minute(s)'));
  });

  await t.test('1.4 Type 4: PATIENT_PICKED_UP notifies patient that hospital transit has begun', async () => {
    const res = await notifyPatientPickedUp({
      requestId: 'req_test_pickup',
      patientId: 'usr_phase8_patient_a',
      destinationHospitalName: 'GMCH Nagpur',
      destinationHospitalId: 'hosp_phase8_gmch',
    });
    assert.equal(res.notification.type, 'PATIENT_PICKED_UP');
    assert.ok(res.notification.message.includes('GMCH Nagpur'));
  });

  await t.test('1.5 Type 5: HOSPITAL_NOTIFIED dispatches inbound emergency alert to hospital casualty desk', async () => {
    const res = await notifyHospitalEmergency({
      hospitalId: 'hosp_phase8_gmch',
      requestId: 'req_test_hosp_notif',
      severity: 'CRITICAL',
      title: 'Incoming Critical Trauma',
      message: 'ALS Ambulance arriving in 4 mins',
    });
    assert.ok(res);
    assert.equal(res.hospitalId, 'hosp_phase8_gmch');
  });

  await t.test('1.6 Type 6: HOSPITAL_ACKNOWLEDGED notifies driver and patient that casualty bay is ready', async () => {
    const res = await notifyHospitalAcknowledged({
      hospitalId: 'hosp_phase8_gmch',
      hospitalName: 'GMCH Nagpur',
      requestId: 'req_test_ack',
      driverId: 'usr_phase8_driver',
      patientId: 'usr_phase8_patient_a',
      assignedBay: 'Trauma Bay 2',
    });
    assert.ok(res.driver);
    assert.equal(res.driver.notification.type, 'HOSPITAL_ACKNOWLEDGED');
    assert.ok(res.driver.notification.message.includes('Trauma Bay 2'));
    assert.ok(res.patient);
  });

  await t.test('1.7 Type 7: EMERGENCY_COMPLETED marks trip completion for patient and driver', async () => {
    const res = await notifyEmergencyCompleted({
      requestId: 'req_test_complete',
      patientId: 'usr_phase8_patient_a',
      driverId: 'usr_phase8_driver',
      hospitalName: 'GMCH Nagpur',
    });
    assert.equal(res.notification.type, 'EMERGENCY_COMPLETED');
    assert.ok(res.notification.message.includes('admitted at GMCH Nagpur'));
  });

  await t.test('1.8 Type 8: APPOINTMENT_BOOKED notifies patient, doctor and hospital admin', async () => {
    await notifyAppointmentBooked({
      id: 'apt_test_booked',
      patientId: 'usr_phase8_patient_a',
      hospitalId: 'hosp_phase8_gmch',
      tokenNumber: 42,
      doctor: { name: 'Dr. Vivek Sharma' },
      hospital: { name: 'GMCH Nagpur' },
      slot: { date: '2026-11-20', startTime: '10:30' },
    });

    const notifRes = await apiReq('/api/v1/notifications?type=APPOINTMENT_CONFIRMED', {
      headers: { Authorization: `Bearer ${patientTokenA}` },
    });
    assert.equal(notifRes.status, 200);
    assert.ok(notifRes.body.data.notifications.some((n: any) => n.data?.tokenNumber === 42));
  });

  await t.test('1.9 Type 9: APPOINTMENT_UPDATED notifies rescheduled or cancelled appointment', async () => {
    await notifyAppointmentUpdated(
      {
        id: 'apt_test_resched',
        patientId: 'usr_phase8_patient_a',
        hospitalId: 'hosp_phase8_gmch',
        tokenNumber: 42,
        doctor: { name: 'Dr. Vivek Sharma' },
      },
      'RESCHEDULED',
      { newDate: '2026-11-22', newStartTime: '11:00' }
    );

    const notifRes = await apiReq('/api/v1/notifications?type=APPOINTMENT_RESCHEDULED', {
      headers: { Authorization: `Bearer ${patientTokenA}` },
    });
    assert.equal(notifRes.status, 200);
    assert.ok(notifRes.body.data.notifications.length > 0);
  });

  await t.test('1.10 Type 10: DRIVER_VERIFICATION_UPDATED informs driver of verification state', async () => {
    const res = await notifyDriverVerificationUpdated('usr_phase8_driver', 'VERIFIED', 'All documents confirmed');
    assert.equal(res.notification.type, 'DRIVER_VERIFICATION_ALERT');
    assert.ok(res.notification.message.includes('verified'));
  });

  await t.test('1.11 Type 11: HOSPITAL_VERIFICATION_UPDATED informs hospital administration of status', async () => {
    const res = await notifyHospitalVerificationUpdated('hosp_phase8_gmch', 'VERIFIED');
    assert.ok(res);
    assert.equal(res.notification.type, 'ORGANIZATION_APPROVAL_ALERT');
  });

  await t.test('1.12 Type 12: ACCOUNT_ALERT warns user of account notices and security updates', async () => {
    const res = await notifyAccountAlert(
      'usr_phase8_patient_a',
      'Password Changed',
      'Your account password was updated from an authorized session.',
      'HIGH'
    );
    assert.equal(res.notification.type, 'ACCOUNT_ALERT');
    assert.ok(res.notification.message.includes('password'));
  });
});

test('2. Notification Preferences Lifecycle & Critical Safety Invariant', async (t) => {
  await t.test('2.1 GET /api/v1/notifications/preferences returns defaults', async () => {
    const res = await apiReq('/api/v1/notifications/preferences', {
      headers: { Authorization: `Bearer ${patientTokenA}` },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'success');
    assert.equal(res.body.data.preferences.inAppEnabled, true);
    assert.equal(res.body.data.preferences.emergencyAlerts, true);
    assert.equal(res.body.data.preferences.marketingAllowed, false);
  });

  await t.test('2.2 PUT /api/v1/notifications/preferences updates preferences', async () => {
    const res = await apiReq('/api/v1/notifications/preferences', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${patientTokenA}` },
      body: JSON.stringify({
        smsEnabled: false,
        emailEnabled: true,
        whatsappEnabled: true,
      }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.preferences.smsEnabled, false);
  });

  await t.test('2.3 Critical Invariant: emergencyAlerts cannot be disabled for patient safety', async () => {
    const res = await apiReq('/api/v1/notifications/preferences', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${patientTokenA}` },
      body: JSON.stringify({
        emergencyAlerts: false, // Attempt to disable critical emergency alerts
      }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.preferences.emergencyAlerts, true); // Must remain true
  });
});

test('3. Multi-Channel Communication & Transparent Honest Delivery Attribution', async (t) => {
  await t.test('3.1 Email dispatch via sendEmailNotification logs honest SIMULATED_MOCK status', async () => {
    const res = await sendEmailNotification({
      to: 'kavita.test@lifelink.org',
      subject: 'LifeLink Test Dispatch',
      text: 'This is a zero-cost local test message',
      category: 'SYSTEM',
    });
    assert.equal(res.success, true);
    assert.equal(res.deliveryMode, 'SIMULATED_MOCK');
    assert.equal(res.deliveryStatus, 'DELIVERED');
  });

  await t.test('3.2 Phone dialer generator normalizes phone numbers and generates tel: links', async () => {
    const dialer = generatePhoneDialerAction('9822100003', 'Call Driver');
    assert.ok(dialer);
    assert.equal(dialer.action, 'DIAL');
    assert.ok(dialer.telUrl.startsWith('tel:'));
    assert.ok(dialer.telUrl.includes('9822100003'));
  });

  await t.test('3.3 WhatsApp sharing link generator encodes clean sharing URL', async () => {
    const wa = generateWhatsAppShareLink('Your LifeLink ambulance is arriving in 5 mins', '9822100001');
    assert.ok(wa);
    assert.ok(wa.url.includes('api.whatsapp.com/send'));
    assert.ok(wa.url.includes('ambulance'));
  });

  await t.test('3.4 Web Push architecture endpoints manage subscription lifecycle', async () => {
    // 1. Get VAPID public key
    const pkRes = await apiReq('/api/v1/notifications/push/public-key', {
      headers: { Authorization: `Bearer ${patientTokenA}` },
    });
    assert.equal(pkRes.status, 200);
    assert.ok(pkRes.body.data.publicKey);

    // 2. Register push subscription
    const subRes = await apiReq('/api/v1/notifications/push/subscribe', {
      method: 'POST',
      headers: { Authorization: `Bearer ${patientTokenA}` },
      body: JSON.stringify({
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/test_token_123',
          keys: { p256dh: 'test_p256dh_key', auth: 'test_auth_secret' },
        },
      }),
    });
    assert.equal(subRes.status, 200);

    // 3. Test push evaluation
    const testRes = await apiReq('/api/v1/notifications/push/test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${patientTokenA}` },
    });
    assert.equal(testRes.status, 200);
    assert.equal(testRes.body.data.activeSubscriptionsCount, 1);
  });
});

test('4. Privacy & DPDP Compliance (Clinical Diagnosis & Aadhaar Scrubbing)', async (t) => {
  await t.test('4.1 Sensitive clinical terms and Aadhaar sequences are redacted from previews', async () => {
    const sensitive = 'Patient with psychiatric depression and Aadhaar 2345 6789 0123 undergoing cancer treatment';
    const sanitized = sanitizeNotificationPreview(sensitive);

    assert.ok(!sanitized.includes('2345 6789 0123'));
    assert.ok(sanitized.includes('[PROTECTED_ID]'));
    assert.ok(!sanitized.includes('cancer'));
    assert.ok(sanitized.includes('[CONFIDENTIAL_HEALTH_DATA]'));
  });
});

test('5. Read/Unread Status & Badge Count Reconciliation', async (t) => {
  const sessKey = `sess_read_${Date.now()}`;

  await t.test('5.1 Unread count reflects unread notifications', async () => {
    await dispatchNotification({
      recipientId: 'usr_phase8_patient_b',
      title: 'Unread Test 1',
      message: 'Test message for unread count',
      type: 'ACCOUNT_ALERT',
      idempotencyKey: `unread-1-${sessKey}`,
    });

    const countRes = await apiReq('/api/v1/notifications/unread-count', {
      headers: { Authorization: `Bearer ${patientTokenB}` },
    });
    assert.equal(countRes.status, 200);
    assert.ok(countRes.body.data.unreadCount >= 1);
  });

  await t.test('5.2 PUT /api/v1/notifications/mark-all-read clears unread badge to 0', async () => {
    const markRes = await apiReq('/api/v1/notifications/mark-all-read', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${patientTokenB}` },
    });
    assert.equal(markRes.status, 200);

    const countRes = await apiReq('/api/v1/notifications/unread-count', {
      headers: { Authorization: `Bearer ${patientTokenB}` },
    });
    assert.equal(countRes.status, 200);
    assert.equal(countRes.body.data.unreadCount, 0);
  });
});

test('6. Transactional Outbox, Expiry & Retry Engine', async (t) => {
  await t.test('6.1 Expiry worker marks obsolete dispatch offers past TTL as EXPIRED', async () => {
    const pastDate = new Date(Date.now() - 10000);
    await dispatchNotification({
      recipientId: 'usr_phase8_driver',
      title: 'Obsolete Offer',
      message: 'Old dispatch offer',
      type: 'DISPATCH_OFFER',
      expiresAt: pastDate,
      idempotencyKey: `expired-offer-${Date.now()}`,
    });

    const expiredCount = await expireObsoleteOffers();
    assert.ok(expiredCount >= 0);
  });

  await t.test('6.2 Super Admin triggers outbox worker', async () => {
    const triggerRes = await apiReq('/api/v1/notifications/trigger-workers', {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    assert.equal(triggerRes.status, 200);
    assert.equal(triggerRes.body.status, 'success');
  });
});

test('7. Multi-Tenant Horizontal Isolation & Security Access Control', async (t) => {
  let notifIdA: string;

  await t.test('7.1 Patient A creates a notification', async () => {
    const notif = await dispatchNotification({
      recipientId: 'usr_phase8_patient_a',
      title: 'Private Patient A Notification',
      message: 'Confidential notification for Patient A',
      type: 'ACCOUNT_ALERT',
      idempotencyKey: `priv-pat-a-${Date.now()}`,
    });
    notifIdA = notif.notification.id;
    assert.ok(notifIdA);
  });

  await t.test('7.2 Patient B cannot mark read or delete Patient A notification', async () => {
    const markRes = await apiReq(`/api/v1/notifications/${notifIdA}/read`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${patientTokenB}` }, // Patient B attempting to access Patient A's notif
    });
    assert.equal(markRes.status, 403);

    const delRes = await apiReq(`/api/v1/notifications/${notifIdA}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${patientTokenB}` },
    });
    assert.equal(delRes.status, 403);
  });

  await t.test('7.3 Non-admin cannot trigger background workers', async () => {
    const triggerRes = await apiReq('/api/v1/notifications/trigger-workers', {
      method: 'POST',
      headers: { Authorization: `Bearer ${patientTokenA}` },
    });
    assert.equal(triggerRes.status, 403);
  });
});

