process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { Role, AppointmentStatus, RequestStatus } from '@prisma/client';

let server: http.Server;
let baseUrl: string;

const JWT_SECRET = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';

function createToken(payload: { id: string; email: string; role: Role; name: string; doctorId?: string; hospitalId?: string }) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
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

// Test state
let registeredDoctorToken: string = '';
let registeredDoctorId: string = '';
let seedDoctorToken: string = '';
let seedDoctorId: string = '';
let seedPatientId: string = '';
let hospitalAdminToken: string = '';
let testAppointmentId: string = '';
let testSlotId: string = '';
let testAffiliationId: string = '';

// ============================================================================
// 1. DOCTOR AUTHENTICATION & REGISTRATION
// ============================================================================
test('1. Doctor Registration - Valid credentials and medical registration number', async () => {
  const payload = {
    name: 'Dr. Vikram Deshmukh',
    email: 'dr.vikram@lifelink.dev',
    phone: '+919876543299',
    password: 'Password@123',
    specialization: 'Orthopedics',
    qualification: 'MBBS, MS Orthopedics (Gold Medalist)',
    registrationNumber: 'MMC/2015/09/4412',
    registrationAuthority: 'Maharashtra Medical Council',
    yearsOfExperience: 11,
    consultationFee: 750,
    languagesSpoken: ['English', 'Hindi', 'Marathi'],
    clinicAddress: 'Clinic 4B, Ramdaspeth, Nagpur, Maharashtra',
  };

  const res = await fetch(`${baseUrl}/api/v1/auth/doctor/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const body = (await res.json()) as any;
  assert.equal(res.status, 201, `Registration should return 201. Body: ${JSON.stringify(body)}`);
  assert.equal(body.status, 'success');
  assert.ok(body.token, 'Should return access token');
  assert.equal(body.user.role, 'DOCTOR');
  assert.ok(body.user.doctorProfile, 'Should return attached doctor profile');
  assert.equal(body.user.doctorProfile.registrationNumber, 'MMC/2015/09/4412');
  assert.equal(body.user.doctorProfile.specialization, 'Orthopedics');

  registeredDoctorToken = body.token;
  registeredDoctorId = body.user.doctorProfile.id;
});

test('2. Doctor Login - Authenticate seed doctor Dr. Rajesh Sharma', async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/doctor/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'doctor.rajesh@lifelink.com',
      password: 'password123',
    }),
  });

  const body = (await res.json()) as any;
  assert.equal(res.status, 200, `Login should return 200. Body: ${JSON.stringify(body)}`);
  assert.equal(body.status, 'success');
  assert.ok(body.token);
  assert.equal(body.user.role, 'DOCTOR');
  assert.ok(body.user.doctorProfile);
  assert.equal(body.user.doctorProfile.specialization, 'Cardiology');

  seedDoctorToken = body.token;
  seedDoctorId = body.user.doctorProfile.id;
});

// Setup tokens for hospital admin and patient
test('Setup - Locate hospital admin and sample patient', async () => {
  const hospAdmin = await prisma.user.findFirst({
    where: { email: 'admin.gmch@lifelink.com' },
  });
  assert.ok(hospAdmin, 'Hospital admin user must exist');
  hospitalAdminToken = createToken({
    id: hospAdmin.id,
    email: hospAdmin.email,
    role: Role.ADMIN_HOSPITAL,
    name: hospAdmin.name,
    hospitalId: hospAdmin.hospitalId || 'hosp-gmch-nagpur',
  });

  const patient = await prisma.user.findFirst({
    where: { role: Role.PATIENT },
  });
  assert.ok(patient, 'Patient user must exist');
  seedPatientId = patient.id;
});

// ============================================================================
// 2. DOCTOR PROFILE & AVAILABILITY WORKFLOW
// ============================================================================
test('3. Doctor Profile - Fetch current profile and update consultation details', async () => {
  const getRes = await fetch(`${baseUrl}/api/v1/doctor/profile`, {
    headers: { Authorization: `Bearer ${registeredDoctorToken}` },
  });
  const getBody = (await getRes.json()) as any;
  assert.equal(getRes.status, 200);
  assert.ok(getBody.doctor, 'Doctor object must exist');
  assert.equal(getBody.doctor.specialization, 'Orthopedics');

  // Update profile
  const putRes = await fetch(`${baseUrl}/api/v1/doctor/profile`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${registeredDoctorToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      bio: 'Senior Joint Replacement Specialist with over 1,500 successful surgeries.',
      consultationFee: 800,
      clinicAddress: 'Apex Ortho Center, Wardha Road, Nagpur',
      languagesSpoken: ['English', 'Hindi', 'Marathi', 'Gujarati'],
    }),
  });
  const putBody = (await putRes.json()) as any;
  assert.equal(putRes.status, 200);
  assert.equal(putBody.doctor.consultationFee, 800);
  assert.equal(putBody.doctor.clinicAddress, 'Apex Ortho Center, Wardha Road, Nagpur');
  assert.ok(putBody.doctor.languagesSpoken.includes('Gujarati'));
});

test('4. Doctor Availability - Toggle active consultation status', async () => {
  const toggleOff = await fetch(`${baseUrl}/api/v1/doctor/availability`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${registeredDoctorToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ isAvailable: false }),
  });
  const offBody = (await toggleOff.json()) as any;
  assert.equal(toggleOff.status, 200);
  assert.equal(offBody.doctor.isAvailable, false);

  const toggleOn = await fetch(`${baseUrl}/api/v1/doctor/availability`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${registeredDoctorToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ isAvailable: true }),
  });
  const onBody = (await toggleOn.json()) as any;
  assert.equal(toggleOn.status, 200);
  assert.equal(onBody.doctor.isAvailable, true);
});

// ============================================================================
// 3. DOCTOR DASHBOARD & KPI METRICS
// ============================================================================
test('5. Doctor Dashboard - Fetch clinical operational KPI metrics', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctor/dashboard`, {
    headers: { Authorization: `Bearer ${registeredDoctorToken}` },
  });
  const body = (await res.json()) as any;
  assert.equal(res.status, 200);
  assert.equal(body.status, 'success');
  assert.ok(body.metrics);
  assert.equal(typeof body.metrics.todayTotal, 'number');
  assert.equal(typeof body.metrics.upcomingTotal, 'number');
  assert.equal(typeof body.metrics.pendingRequests, 'number');
  assert.equal(typeof body.metrics.completedTotal, 'number');
  assert.ok(Array.isArray(body.todaySchedule));
  assert.ok(Array.isArray(body.emergencyAlerts));
});

// ============================================================================
// 4. SLOT GENERATION & APPOINTMENT WORKFLOW
// ============================================================================
test('6. Slot Management - Create and list consultation slots', async () => {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  const createRes = await fetch(`${baseUrl}/api/v1/doctor/slots`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${registeredDoctorToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      date: tomorrow,
      startTime: '10:00',
      endTime: '11:00',
      slotDurationMinutes: 30,
    }),
  });
  const createBody = (await createRes.json()) as any;
  assert.equal(createRes.status, 201, `Slot creation failed: ${JSON.stringify(createBody)}`);
  assert.equal(createBody.status, 'success');
  assert.ok(createBody.slots.length >= 1, 'Should create slots');
  testSlotId = createBody.slots[0].id;
});

test('7. Appointment Management - Assign, retrieve, and update appointment status', async () => {
  // Create an appointment for registered doctor with seed patient
  const appointment = await prisma.appointment.create({
    data: {
      doctorId: registeredDoctorId,
      patientId: seedPatientId,
      hospitalId: 'hosp-gmch-nagpur',
      slotId: testSlotId,
      tokenNumber: 1,
      status: AppointmentStatus.BOOKED,
      symptoms: 'Persistent knee joint swelling following sports injury',
      notes: 'Initial consultation request',
    },
  });
  testAppointmentId = appointment.id;

  // Doctor fetches appointments queue
  const listRes = await fetch(`${baseUrl}/api/v1/doctor/appointments?status=BOOKED`, {
    headers: { Authorization: `Bearer ${registeredDoctorToken}` },
  });
  const listBody = (await listRes.json()) as any;
  assert.equal(listRes.status, 200);
  assert.ok(listBody.appointments.some((a: any) => a.id === testAppointmentId));

  // Doctor confirms appointment
  const confirmRes = await fetch(`${baseUrl}/api/v1/doctor/appointments/${testAppointmentId}/status`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${registeredDoctorToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status: 'CONFIRMED' }),
  });
  const confirmBody = (await confirmRes.json()) as any;
  assert.equal(confirmRes.status, 200);
  assert.equal(confirmBody.appointment.status, 'CONFIRMED');
});

// ============================================================================
// 5. PATIENT PRIVACY & DPDP ACT 2023 ACCESS CONTROL AUDIT
// ============================================================================
test('8. Patient Management - Authorized doctor accesses assigned patient medical records', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctor/patients/${seedPatientId}`, {
    headers: { Authorization: `Bearer ${registeredDoctorToken}` },
  });
  const body = (await res.json()) as any;
  assert.equal(res.status, 200);
  assert.equal(body.status, 'success');
  assert.equal(body.patient.id, seedPatientId);
  assert.ok(body.accessAuditRecorded, 'Access audit must be recorded');

  // Verify DPDP Act 2023 audit record in database
  const auditLogs = await prisma.medicalRecordAccessAuditLog.findMany({
    where: {
      doctorId: registeredDoctorId,
      patientId: seedPatientId,
    },
  });
  assert.ok(auditLogs.length > 0, 'Audit log entry must exist in database');
});

test('9. Patient Management - Unauthorized doctor is rejected (HTTP 403 Forbidden)', async () => {
  // Create an unrelated second patient with no appointments or emergencies with seed doctor
  const unrelatedPatient = await prisma.user.create({
    data: {
      email: 'unrelated.patient@lifelink.dev',
      name: 'Unrelated Patient',
      role: Role.PATIENT,
      passwordHash: 'dummy-hash',
    },
  });

  const res = await fetch(`${baseUrl}/api/v1/doctor/patients/${unrelatedPatient.id}`, {
    headers: { Authorization: `Bearer ${seedDoctorToken}` },
  });
  const body = (await res.json()) as any;
  assert.equal(res.status, 403, 'Unrelated doctor must be blocked with HTTP 403 Forbidden');
  assert.ok(
    body.code === 'UNAUTHORIZED_PATIENT_ACCESS' || body.code === 'PATIENT_RECORD_ACCESS_FORBIDDEN',
    `Expected forbidden code, got ${body.code}`
  );
});

// ============================================================================
// 6. CLINICAL CONSULTATION NOTE & DIGITAL PRESCRIPTION
// ============================================================================
test('10. Clinical Consultation - Record notes, vitals, prescriptions, and auto-complete appointment', async () => {
  const consultPayload = {
    appointmentId: testAppointmentId,
    patientId: seedPatientId,
    diagnosis: 'Acute Meniscal Strain, Right Knee',
    clinicalNotes: 'Mild effusion observed. McMurray test positive. Advised cold compression and rest.',
    symptoms: 'Swelling, joint tenderness, stiffness on flexion',
    vitals: {
      bloodPressure: '124/82 mmHg',
      heartRate: '74 bpm',
      temperature: '98.4 F',
      spO2: '99%',
    },
    prescriptions: [
      { medicine: 'Aceclofenac + Paracetamol', dosage: '100mg/325mg', frequency: 'Twice daily', duration: '5 days', instructions: 'After meals' },
      { medicine: 'Pantoprazole', dosage: '40mg', frequency: 'Once daily before breakfast', duration: '5 days' },
    ],
    followUpDate: new Date(Date.now() + 7 * 86400000).toISOString(),
    followUpNotes: 'Review with MRI Right Knee if pain persists after 5 days.',
    isEmergency: false,
  };

  const res = await fetch(`${baseUrl}/api/v1/doctor/consultations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${registeredDoctorToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(consultPayload),
  });

  const body = (await res.json()) as any;
  assert.equal(res.status, 201);
  assert.equal(body.status, 'success');
  assert.ok(body.consultation.id);
  assert.equal(body.consultation.diagnosis, 'Acute Meniscal Strain, Right Knee');
  assert.equal(body.consultation.prescriptions.length, 2);

  // Verify the linked appointment is automatically marked as COMPLETED
  const updatedAppt = await prisma.appointment.findUnique({
    where: { id: testAppointmentId },
  });
  assert.equal(updatedAppt?.status, AppointmentStatus.COMPLETED);

  // Verify consultation record retrieval
  const fetchRes = await fetch(`${baseUrl}/api/v1/doctor/consultations/${testAppointmentId}`, {
    headers: { Authorization: `Bearer ${registeredDoctorToken}` },
  });
  const fetchBody = (await fetchRes.json()) as any;
  assert.equal(fetchRes.status, 200);
  assert.equal(fetchBody.consultation.diagnosis, 'Acute Meniscal Strain, Right Knee');
});

// ============================================================================
// 7. HOSPITAL AFFILIATION WORKFLOW
// ============================================================================
test('11. Hospital Affiliation - Doctor requests affiliation, hospital admin reviews and approves', async () => {
  // Doctor requests affiliation with GMCH
  const reqRes = await fetch(`${baseUrl}/api/v1/doctor/affiliations/request`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${registeredDoctorToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      hospitalId: 'hosp-gmch-nagpur',
      department: 'Department of Orthopedics & Trauma',
      notes: 'Requesting visiting consultant privileges for joint reconstruction cases.',
    }),
  });
  const reqBody = (await reqRes.json()) as any;
  assert.equal(reqRes.status, 201);
  assert.equal(reqBody.status, 'success');
  assert.equal(reqBody.affiliation.affiliationStatus, 'PENDING');
  testAffiliationId = reqBody.affiliation.id;

  // Hospital admin checks pending affiliations
  const hospCheckRes = await fetch(`${baseUrl}/api/v1/hospitals/affiliations?status=PENDING`, {
    headers: { Authorization: `Bearer ${hospitalAdminToken}` },
  });
  const hospCheckBody = (await hospCheckRes.json()) as any;
  assert.equal(hospCheckRes.status, 200);
  assert.ok(hospCheckBody.affiliations.some((a: any) => a.id === testAffiliationId));

  // Hospital admin approves doctor's affiliation
  const approveRes = await fetch(`${baseUrl}/api/v1/hospitals/affiliations/${testAffiliationId}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${hospitalAdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      status: 'APPROVED',
      department: 'Department of Orthopedics & Trauma',
      notes: 'Credentials verified with MMC directory. Approved as Visiting Consultant.',
    }),
  });
  const approveBody = (await approveRes.json()) as any;
  assert.equal(approveRes.status, 200);
  assert.equal(approveBody.affiliation.affiliationStatus, 'APPROVED');

  // Doctor views updated affiliations list
  const docAffRes = await fetch(`${baseUrl}/api/v1/doctor/affiliations`, {
    headers: { Authorization: `Bearer ${registeredDoctorToken}` },
  });
  const docAffBody = (await docAffRes.json()) as any;
  assert.equal(docAffRes.status, 200);
  const foundAff = docAffBody.affiliations.find((a: any) => a.id === testAffiliationId);
  assert.ok(foundAff);
  assert.equal(foundAff.affiliationStatus, 'APPROVED');
});

// ============================================================================
// 8. EMERGENCY ON-CALL CASE TRIAGING & ACKNOWLEDGMENT
// ============================================================================
test('12. Emergency Support - Inbound emergency case alerting and acknowledgment', async () => {
  // Create an active emergency request affiliated with doctor's hospital
  const emergencyReq = await prisma.emergencyRequest.create({
    data: {
      patientId: seedPatientId,
      hospitalId: 'hosp-gmch-nagpur',
      status: RequestStatus.ACCEPTED,
      pickupAddress: 'Sitabuldi Square, Nagpur',
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      category: 'TRAUMA',
    },
  });

  // Doctor fetches emergency cases
  const emerRes = await fetch(`${baseUrl}/api/v1/doctor/emergency-cases`, {
    headers: { Authorization: `Bearer ${registeredDoctorToken}` },
  });
  const emerBody = (await emerRes.json()) as any;
  assert.equal(emerRes.status, 200);
  assert.ok(emerBody.emergencyCases.some((c: any) => c.id === emergencyReq.id));

  // Doctor acknowledges emergency case
  const ackRes = await fetch(`${baseUrl}/api/v1/doctor/emergency-cases/${emergencyReq.id}/acknowledge`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${registeredDoctorToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      notes: 'On standby for emergency orthopedics trauma consultation.',
      etaMinutes: 10,
    }),
  });
  const ackBody = (await ackRes.json()) as any;
  assert.equal(ackRes.status, 200);
  assert.equal(ackBody.status, 'success');
  assert.equal(ackBody.emergencyCaseId, emergencyReq.id);
});
