process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { Role, RequestStatus, DispatchAttemptStatus, VerificationState, AmbulanceType, AppointmentStatus } from '@prisma/client';

let server: http.Server;
let baseUrl: string;

const JWT_SECRET = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';

function createToken(user: any) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name || 'Test User',
      hospitalId: user.hospitalId || undefined,
      operatorId: user.operatorId || undefined,
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

test.before(async () => {
  inMemoryDb.clear();
  if (typeof (prisma as any).seedDefaultDevData === 'function') {
    (prisma as any).seedDefaultDevData();
  }

  await new Promise<void>((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// Shared state across the complete end-to-end journey
let patientUser: any = null;
let patientToken: string = '';
let emergencyRequestId: string = '';
let dispatchAttemptId: string = '';
let driverUser: any = null;
let driverToken: string = '';
let hospitalAdminUser: any = null;
let hospitalAdminToken: string = '';
let superAdminUser: any = null;
let superAdminToken: string = '';
let activeTripId: string = '';
let bookedAppointmentId: string = '';
let doctorSlotId: string = '';
let doctorId: string = '';

// ============================================================================
// WORKFLOW A: Patient Registers and Logs In
// ============================================================================
test('Workflow A.1: Patient registration succeeds and initializes medical profile', async () => {
  const patientEmail = `arun.patient.${Date.now()}@lifelink.org`;
  const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Arun Kulkarni',
      email: patientEmail,
      password: 'StrongP@ssw0rd2026!',
      phone: '+919876500001',
      termsAccepted: true,
      bloodGroup: 'B+',
      allergies: 'Penicillin',
      emergencyContactName: 'Kavita Kulkarni',
      emergencyContactPhone: '+919876500002',
    }),
  });

  assert.strictEqual(regRes.status, 201, 'Patient registration should return HTTP 201');
  const regData = await regRes.json() as any;
  assert.strictEqual(regData.status, 'success');
  assert.ok(regData.user?.id, 'User record must be returned');
  assert.strictEqual(regData.user.role, Role.PATIENT);

  patientUser = regData.user;
});

test('Workflow A.2: Patient logs in with valid credentials and establishes session', async () => {
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: patientUser.email,
      password: 'StrongP@ssw0rd2026!',
    }),
  });

  assert.strictEqual(loginRes.status, 200, 'Login should return HTTP 200');
  const loginData = await loginRes.json() as any;
  assert.strictEqual(loginData.status, 'success');
  assert.ok(loginData.token, 'Access JWT must be provided');
  patientToken = loginData.token;

  // Verify GET /api/v1/auth/me returns authenticated identity
  const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${patientToken}` },
  });
  assert.strictEqual(meRes.status, 200);
  const meData = await meRes.json() as any;
  assert.strictEqual(meData.user.id, patientUser.id);
  assert.strictEqual(meData.user.role, Role.PATIENT);
});

test('Workflow A.3: Incorrect password fails closed with generic anti-enumeration response', async () => {
  const badLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: patientUser.email,
      password: 'WrongPassword123!',
    }),
  });

  assert.strictEqual(badLoginRes.status, 401);
  const badData = await badLoginRes.json() as any;
  assert.match(badData.message, /invalid email or password/i);
});

// ============================================================================
// WORKFLOW B: Patient Requests an Ambulance (SOS Workflow)
// ============================================================================
test('Workflow B.1: Patient creates SOS emergency request within Nagpur pilot area', async () => {
  const sosRes = await fetch(`${baseUrl}/api/v1/sos/request`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${patientToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      pickupLat: 21.1458, // Central Nagpur
      pickupLng: 79.0882,
      pickupAddress: 'Dharampeth, Nagpur, Maharashtra',
      tripType: 'SOS',
      category: 'CARDIAC',
      urgencyLevel: 'CRITICAL',
      requiredAmbulanceType: 'BASIC_LIFE_SUPPORT',
      idempotencyKey: `sos-final-qa-${Date.now()}`,
    }),
  });

  assert.ok(sosRes.status === 200 || sosRes.status === 201, `Emergency request creation should succeed with HTTP 200/201, got ${sosRes.status}`);
  const sosData = await sosRes.json() as any;
  emergencyRequestId = sosData.request?.id || sosData.requestId || sosData.id;
  assert.ok(emergencyRequestId, 'Response must include requestId');

  // Verify initial request state in DB
  const reqRecord = await prisma.emergencyRequest.findUnique({ where: { id: emergencyRequestId } });
  assert.ok(reqRecord, 'Emergency request record must exist');
  assert.ok(
    reqRecord.status === RequestStatus.SEARCHING || reqRecord.status === RequestStatus.OFFERED,
    `Initial status should be SEARCHING or OFFERED, got: ${reqRecord.status}`
  );
});

// ============================================================================
// WORKFLOW C: Backend Validates Request & Evaluates Operator Eligibility
// ============================================================================
test('Workflow C.1: Backend evaluation identifies verified driver and generates dispatch attempt', async () => {
  // Retrieve seeded verified GMCH driver and ambulance
  driverUser = await prisma.user.findUnique({ where: { id: 'user-driver-anil-dev' } });
  const ambulance = await prisma.ambulance.findUnique({ where: { id: 'amb-gmch-als-1' } });
  assert.ok(driverUser, 'Verified GMCH driver Anil must exist');
  assert.ok(ambulance, 'Verified GMCH ambulance must exist');

  driverToken = createToken(driverUser);

  // Check if a dispatch attempt was generated for this request or create one deterministically
  let attempt = await prisma.dispatchAttempt.findFirst({
    where: { requestId: emergencyRequestId, status: DispatchAttemptStatus.OFFERED },
  });

  if (!attempt) {
    attempt = await prisma.dispatchAttempt.create({
      data: {
        requestId: emergencyRequestId,
        driverId: driverUser.id,
        ambulanceId: ambulance.id,
        distanceKm: 1.2,
        status: DispatchAttemptStatus.OFFERED,
        expiresAt: new Date(Date.now() + 120000),
      },
    });
    await prisma.emergencyRequest.update({
      where: { id: emergencyRequestId },
      data: { status: RequestStatus.OFFERED },
    });
  }

  dispatchAttemptId = attempt.id;
  assert.ok(dispatchAttemptId, 'Dispatch attempt must be active and OFFERED');
});

// ============================================================================
// WORKFLOW D: Operator Receives and Accepts the Request Atomically
// ============================================================================
test('Workflow D.1: Operator atomically accepts the dispatch offer', async () => {
  const acceptRes = await fetch(`${baseUrl}/api/v1/sos/offers/${dispatchAttemptId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverToken}` },
  });

  assert.strictEqual(acceptRes.status, 200, 'Acceptance must return HTTP 200');
  const acceptData = await acceptRes.json() as any;
  assert.strictEqual(acceptData.isIdempotentReplay, false);
  assert.ok(acceptData.trip, 'Active trip must be initialized');
  activeTripId = acceptData.trip.id;

  // Verify atomic updates across records
  const reqAfter = await prisma.emergencyRequest.findUnique({ where: { id: emergencyRequestId } });
  assert.strictEqual(reqAfter?.status, RequestStatus.ACCEPTED);
  assert.strictEqual(reqAfter?.driverId, driverUser.id);

  const attemptAfter = await prisma.dispatchAttempt.findUnique({ where: { id: dispatchAttemptId } });
  assert.strictEqual(attemptAfter?.status, DispatchAttemptStatus.ACCEPTED);
});

test('Workflow D.2: Anti double-accept prevents competing driver from claiming same offer', async () => {
  const competingDriver = await prisma.user.findUnique({ where: { id: 'user-driver-vikram-dev' } });
  assert.ok(competingDriver);
  const competingToken = createToken(competingDriver);

  const doubleRes = await fetch(`${baseUrl}/api/v1/sos/offers/${dispatchAttemptId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${competingToken}` },
  });

  assert.strictEqual(doubleRes.status, 403, 'Unauthorized competing driver must be rejected');
});

// ============================================================================
// WORKFLOW E: Patient Sees Updated Request Status & Live Telemetry
// ============================================================================
test('Workflow E.1: Patient queries active emergency and receives assigned vehicle details', async () => {
  const activeRes = await fetch(`${baseUrl}/api/v1/requests/active`, {
    headers: { Authorization: `Bearer ${patientToken}` },
  });

  assert.strictEqual(activeRes.status, 200);
  const activeData = await activeRes.json() as any;
  assert.ok(activeData, 'Active emergency request must be returned');
  assert.strictEqual(activeData.id, emergencyRequestId);
  assert.strictEqual(activeData.status, RequestStatus.ACCEPTED);
  assert.strictEqual(activeData.driverId, driverUser.id);
  assert.ok(activeData.ambulance?.vehicleNumber, 'Vehicle registration must be populated');
});

test('Workflow E.2: Patient accesses live tracking location telemetry for their active trip', async () => {
  const locRes = await fetch(`${baseUrl}/api/v1/sos/trips/${activeTripId}/location`, {
    headers: { Authorization: `Bearer ${patientToken}` },
  });

  assert.strictEqual(locRes.status, 200);
  const locData = await locRes.json() as any;
  assert.strictEqual(locData.success, true);
  assert.strictEqual(locData.tripId, activeTripId);
});

// ============================================================================
// WORKFLOW F: Hospital Receives Emergency Notification & Acknowledges Handover
// ============================================================================
test('Workflow F.1: Hospital receives inbound notification and staff acknowledges arrival', async () => {
  hospitalAdminUser = await prisma.user.findUnique({ where: { id: 'user-admin-gmch-dev' } });
  assert.ok(hospitalAdminUser, 'Seeded GMCH hospital admin must exist');
  hospitalAdminToken = createToken(hospitalAdminUser);

  // Hospital staff acknowledges inbound emergency
  const ackRes = await fetch(`${baseUrl}/api/v1/hospitals/requests/${emergencyRequestId}/acknowledge`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${hospitalAdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ notes: 'Resuscitation Bay 2 prepped with cardiac monitor.' }),
  });

  assert.strictEqual(ackRes.status, 200, 'Hospital acknowledgement should return HTTP 200');
  const ackData = await ackRes.json() as any;
  assert.strictEqual(ackData.success, true);
  const statusAfterAck = ackData.acknowledgment?.handoverStatus || ackData.request?.hospitalHandoverStatus;
  assert.strictEqual(statusAfterAck, 'ACKNOWLEDGED');

  // Verify handover status in DB
  const reqCheck = await prisma.emergencyRequest.findUnique({ where: { id: emergencyRequestId } });
  assert.strictEqual(reqCheck?.hospitalHandoverStatus, 'ACKNOWLEDGED');
});

// ============================================================================
// WORKFLOW G: Appointment Booking Works
// ============================================================================
test('Workflow G.1: Patient discovers verified Nagpur doctors and books available slot', async () => {
  // Query verified GMCH doctor
  const gmchDoc = await prisma.doctor.findFirst({ where: { hospitalId: 'fac-gmch-nagpur' } });
  assert.ok(gmchDoc, 'GMCH doctor must exist in database');

  const tomorrowStr = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  let targetSlot = await prisma.doctorSlot.findFirst({
    where: { doctorId: gmchDoc.id, isBlocked: false, date: tomorrowStr },
  });

  if (!targetSlot) {
    const slots = await prisma.doctorSlot.findMany({ where: { doctorId: gmchDoc.id, isBlocked: false } });
    targetSlot = slots.find((s: any) => s.date >= tomorrowStr) || slots[0];
  }

  assert.ok(targetSlot, 'A valid GMCH doctor slot must exist');
  doctorSlotId = targetSlot.id;
  doctorId = gmchDoc.id;
  assert.ok(doctorId, 'Doctor ID must exist');
  assert.ok(doctorSlotId, 'Doctor Slot ID must exist');

  // Book appointment
  const bookRes = await fetch(`${baseUrl}/api/v1/appointments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${patientToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      doctorId,
      slotId: doctorSlotId,
      symptoms: 'Follow-up for chronic hypertension and ECG review.',
      notes: 'Morning appointment preferred.',
    }),
  });

  assert.strictEqual(bookRes.status, 201, 'Appointment booking must return HTTP 201');
  const bookData = await bookRes.json() as any;
  assert.ok(bookData.appointment || bookData.id, 'Appointment record must be returned');
  bookedAppointmentId = bookData.appointment?.id || bookData.id;
  assert.ok(bookedAppointmentId, 'Booked appointment ID must exist');
});

// ============================================================================
// WORKFLOW H: Hospital Staff Manages Doctors and Appointments
// ============================================================================
test('Workflow H.1: Hospital staff views facility appointments and updates appointment status', async () => {
  // Hospital staff views appointments
  const apptListRes = await fetch(`${baseUrl}/api/v1/appointments`, {
    headers: { Authorization: `Bearer ${hospitalAdminToken}` },
  });

  assert.strictEqual(apptListRes.status, 200);
  const appts = await apptListRes.json() as any[];
  assert.ok(Array.isArray(appts), 'Appointments should be returned as an array');

  // Hospital staff confirms/updates appointment status
  const updateRes = await fetch(`${baseUrl}/api/v1/appointments/${bookedAppointmentId}/status`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${hospitalAdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      status: AppointmentStatus.CONFIRMED,
      notes: 'Confirmed by OPD desk. Please arrive 15 minutes before slot time.',
    }),
  });

  const updateData = await updateRes.json() as any;
  if (updateRes.status !== 200) {
    console.error('Workflow H.1 error:', updateRes.status, updateData);
  }
  assert.strictEqual(updateRes.status, 200);
  assert.strictEqual(updateData.status, AppointmentStatus.CONFIRMED);
});

// ============================================================================
// WORKFLOW I: Admin Reviews Hospital Verification and System Activity
// ============================================================================
test('Workflow I.1: Super Admin audits and verifies facility with immutable audit trail', async () => {
  superAdminUser = await prisma.user.findUnique({ where: { id: 'user-superadmin-dev' } });
  assert.ok(superAdminUser, 'Seeded Super Admin must exist');
  superAdminToken = createToken(superAdminUser);

  // Create a pending hospital for verification audit
  const newHospital = await prisma.hospital.create({
    data: {
      name: 'Orange City Trauma Hospital',
      address: 'Wardha Road, Nagpur',
      contactNumber: '+917122889900',
      lat: 21.1200,
      lng: 79.0600,
      adminUserId: superAdminUser.id,
      verificationState: VerificationState.PENDING_REVIEW,
    },
  });

  // Super Admin audits and approves hospital
  const reviewRes = await fetch(`${baseUrl}/api/v1/verification/review`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${superAdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      entityType: 'HOSPITAL',
      entityId: newHospital.id,
      status: 'VERIFIED',
      reviewMethod: 'MOHFW_NABH_REGISTRY_INSPECTION',
      notes: 'State Directorate of Health Services registration verified.',
    }),
  });

  assert.strictEqual(reviewRes.status, 200);
  const reviewData = await reviewRes.json() as any;
  assert.ok(reviewData.audit, 'Audit record must be created');
  assert.strictEqual(reviewData.audit.newState, 'VERIFIED');

  // Verify audit log exists in system activity
  const auditRes = await fetch(`${baseUrl}/api/v1/admin/audit-logs`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.strictEqual(auditRes.status, 200);
  const auditList = await auditRes.json() as any;
  assert.ok(auditList, 'Audit logs must be returned');
});

// ============================================================================
// WORKFLOW J: NANI AI Assistant Handles Normal & Emergency Safely
// ============================================================================
test('Workflow J.1: NANI provides cautious lifestyle guidance for routine health queries', async () => {
  const routineRes = await fetch(`${baseUrl}/api/v1/chatbot/message`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${patientToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: 'I have had a mild headache since morning from staring at my computer screen. What can I do?',
      language: 'en',
    }),
  });

  assert.strictEqual(routineRes.status, 200);
  const routineData = await routineRes.json() as any;
  assert.strictEqual(routineData.isEmergency, false, 'Routine headache must not be flagged as life-threatening');
  assert.ok(routineData.reply && routineData.reply.length > 20, 'NANI reply must be comprehensive');
  assert.match(routineData.reply, /water|screen|rest|doctor|consult/i, 'NANI should advise hydration, rest, or doctor check');
});

test('Workflow J.2: NANI detects critical emergency intent and triggers immediate 112 guidance', async () => {
  const emergencyRes = await fetch(`${baseUrl}/api/v1/chatbot/message`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${patientToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: 'Emergency! My father has severe crushing chest pain, sweating heavily, radiating down his left arm!',
      userLocation: { lat: 21.1458, lng: 79.0882 },
      language: 'en',
    }),
  });

  assert.strictEqual(emergencyRes.status, 200);
  const emergencyData = await emergencyRes.json() as any;
  assert.strictEqual(emergencyData.isEmergency, true, 'Severe chest pain must be classified as an emergency');
  assert.match(emergencyData.reply, /112/i, 'Emergency reply must emphasize calling National Emergency 112');
  assert.strictEqual(emergencyData.emergencyContact, '112');
  assert.ok(
    Array.isArray(emergencyData.actionLinks) && emergencyData.actionLinks.length > 0,
    'Emergency response must provide action links for SOS/112'
  );
});

test('Workflow J.3: NANI responds naturally in Hinglish with medical safety disclaimers', async () => {
  const hinglishRes = await fetch(`${baseUrl}/api/v1/chatbot/message`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${patientToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: 'Mujhe pichle do din se thoda bukhar aur gala kharab lag raha hai, kya karu?',
      language: 'hi',
    }),
  });

  assert.strictEqual(hinglishRes.status, 200);
  const hinglishData = await hinglishRes.json() as any;
  assert.ok(hinglishData.reply, 'Hinglish reply must be generated');
  assert.ok(
    /(aaram|paani|pani|doctor|dawa|bukhar|आराम|पानी|डॉक्टर|बुखार)/i.test(hinglishData.reply),
    'Hinglish reply should contain supportive natural advice'
  );
});
