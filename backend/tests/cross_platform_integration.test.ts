process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { Role, AppointmentStatus, RequestStatus, VerificationState } from '@prisma/client';

let server: http.Server;
let baseUrl: string;

const JWT_SECRET = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';

function createToken(payload: { id: string; email: string; role: Role; name: string; doctorId?: string; hospitalId?: string }) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
}

// Test State Across Roles
let patient1Token: string = '';
let patient1Id: string = '';
let patient2Token: string = '';
let patient2Id: string = '';

let doctor1Token: string = '';
let doctor1Id: string = '';
let doctor1UserId: string = '';

let doctor2Token: string = '';
let doctor2Id: string = '';

let hospitalAdminToken: string = '';
let hospitalAdminUserId: string = '';
let hospital1Id: string = '';

let hospital2AdminToken: string = '';
let hospital2Id: string = '';

let superAdminToken: string = '';
let superAdminUserId: string = '';

let doc1SlotId: string = '';
let doc2SlotId: string = '';
let patient1Appointment1Id: string = '';
let patient1Appointment2Id: string = '';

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

  // Setup Role Entities
  // 1. Patient 1 & Patient 2
  const p1User = await prisma.user.create({
    data: {
      name: 'Aarav Patil',
      email: 'aarav.patil@test.dev',
      passwordHash: 'hash',
      role: Role.PATIENT,
      phone: '+919876543210',
      isActive: true,
    },
  });
  patient1Id = p1User.id;
  patient1Token = createToken({ id: p1User.id, email: p1User.email, role: Role.PATIENT, name: p1User.name });

  await prisma.patientProfile.create({
    data: {
      userId: p1User.id,
      bloodGroup: 'O_POSITIVE',
      allergies: 'Penicillin, Dust',
      medicalConditions: 'Mild Hypertension',
      currentMedications: 'Amlodipine 5mg',
      emergencyContactName: 'Sunita Patil',
      emergencyContactPhone: '+919876543219',
      consentEmergencySharing: true,
    },
  });

  const p2User = await prisma.user.create({
    data: {
      name: 'Rohan Sharma',
      email: 'rohan.sharma@test.dev',
      passwordHash: 'hash',
      role: Role.PATIENT,
      phone: '+919876543220',
      isActive: true,
    },
  });
  patient2Id = p2User.id;
  patient2Token = createToken({ id: p2User.id, email: p2User.email, role: Role.PATIENT, name: p2User.name });

  // 2. Hospital 1 (GMCH Nagpur) & Hospital 2 (Mayo Hospital Nagpur)
  const gmchHosp = await prisma.hospital.findFirst({ where: { name: { contains: 'GMCH' } } });
  hospital1Id = gmchHosp?.id || 'fac-gmch-nagpur';
  hospitalAdminUserId = gmchHosp?.adminUserId || 'gmch-admin-user-id';
  hospitalAdminToken = createToken({
    id: hospitalAdminUserId,
    email: 'admin.gmch@lifelink.com',
    role: Role.ADMIN_HOSPITAL,
    name: 'GMCH Hospital Administrator',
    hospitalId: hospital1Id,
  });

  const mayoHosp = await prisma.hospital.findFirst({ where: { name: { contains: 'Mayo' } } });
  hospital2Id = mayoHosp?.id || 'hosp-mayo-nagpur';
  hospital2AdminToken = createToken({
    id: mayoHosp?.adminUserId || 'mayo-admin-user-id',
    email: 'admin.mayo@lifelink.com',
    role: Role.ADMIN_HOSPITAL,
    name: 'Mayo Hospital Administrator',
    hospitalId: hospital2Id,
  });

  // 3. Super Admin
  const sAdminUser = await prisma.user.create({
    data: {
      name: 'Platform Super Director',
      email: 'superadmin.ops@lifelink.com',
      passwordHash: 'hash',
      role: Role.SUPER_ADMIN,
      phone: '+919876543999',
      isActive: true,
    },
  });
  superAdminUserId = sAdminUser.id;
  superAdminToken = createToken({ id: sAdminUser.id, email: sAdminUser.email, role: Role.SUPER_ADMIN, name: sAdminUser.name });

  // 4. Doctor 1 (Dr. Rajesh Sharma) & Doctor 2 (Dr. Anita Roy)
  const d1 = await prisma.doctor.findFirst({ where: { name: { contains: 'Rajesh' } } });
  doctor1Id = d1?.id || 'doc-gmch-cardio-01';
  doctor1UserId = d1?.userId || 'seed-doc-rajesh-uid';
  doctor1Token = createToken({
    id: doctor1UserId,
    email: 'dr.rajesh.sharma@lifelink.org',
    role: Role.DOCTOR,
    name: 'Dr. Rajesh Sharma',
    doctorId: doctor1Id,
  });

  const d2 = await prisma.doctor.findFirst({ where: { name: { contains: 'Anita' } } });
  doctor2Id = d2?.id || 'doc-mayo-ortho-01';
  doctor2Token = createToken({
    id: d2?.userId || 'seed-doc-anita-uid',
    email: 'dr.anita.roy@lifelink.org',
    role: Role.DOCTOR,
    name: 'Dr. Anita Roy',
    doctorId: doctor2Id,
  });

  // Ensure test slots for booking
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000).toISOString().split('T')[0];
  const slot1 = await prisma.doctorSlot.create({
    data: {
      doctorId: doctor1Id,
      date: tomorrow,
      startTime: '10:00',
      endTime: '11:00',
      maxPatients: 5,
      bookedCount: 0,
      slotDurationMinutes: 15,
      isBlocked: false,
    },
  });
  doc1SlotId = slot1.id;

  const slot2 = await prisma.doctorSlot.create({
    data: {
      doctorId: doctor2Id,
      date: tomorrow,
      startTime: '11:30',
      endTime: '12:30',
      maxPatients: 5,
      bookedCount: 0,
      slotDurationMinutes: 15,
      isBlocked: false,
    },
  });
  doc2SlotId = slot2.id;
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// ============================================================================
// SECTION 1: NORMALIZED RELATIONSHIPS & INDEPENDENT IDENTITIES
// ============================================================================

test('1.1. Normalized Schema: Doctor is associated with multiple hospitals simultaneously', async () => {
  // Associate Dr. Rajesh Sharma (primary GMCH) with Mayo Hospital as an affiliated consultant
  const aff = await prisma.hospitalDoctor.create({
    data: {
      hospitalId: hospital2Id,
      doctorId: doctor1Id,
      affiliationStatus: 'APPROVED',
      affiliationSource: 'HOSPITAL_INVITE',
      department: 'Visiting Interventional Cardiology',
      notes: 'Visiting specialist across GMCH and Mayo Hospital',
    },
  });

  assert.ok(aff.id, 'HospitalDoctor affiliation should be created');
  assert.equal(aff.hospitalId, hospital2Id);
  assert.equal(aff.doctorId, doctor1Id);

  // Doctor can query their affiliations and see both GMCH and Mayo
  const res = await fetch(`${baseUrl}/api/v1/doctor/affiliations`, {
    headers: { Authorization: `Bearer ${doctor1Token}` },
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.ok(data.affiliations.length >= 2, 'Doctor should be associated with at least two hospitals');
});

test('1.2. Normalized Schema: Patient can book multiple distinct doctors across different hospitals', async () => {
  // Patient 1 books Doctor 1 at GMCH
  const res1 = await fetch(`${baseUrl}/api/v1/appointments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${patient1Token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      doctorId: doctor1Id,
      hospitalId: hospital1Id,
      slotId: doc1SlotId,
      symptoms: 'Chest tightness on exertion',
    }),
  });
  assert.equal(res1.status, 201);
  const data1: any = await res1.json();
  assert.ok(data1.appointment?.id);
  patient1Appointment1Id = data1.appointment.id;
  assert.ok(data1.tokenString || data1.appointment?.tokenString);

  // Same Patient 1 books Doctor 2 at Mayo Hospital
  const res2 = await fetch(`${baseUrl}/api/v1/appointments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${patient1Token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      doctorId: doctor2Id,
      hospitalId: hospital2Id,
      slotId: doc2SlotId,
      symptoms: 'Knee joint pain after morning jog',
    }),
  });
  assert.equal(res2.status, 201);
  const data2: any = await res2.json();
  assert.ok(data2.appointment?.id);
  patient1Appointment2Id = data2.appointment.id;

  assert.notEqual(patient1Appointment1Id, patient1Appointment2Id);
});

// ============================================================================
// SECTION 2: PATIENT ROLE WORKFLOWS
// ============================================================================

test('2.1. Patient discovers verified doctors with specialization and city filters', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctors?specialization=Cardiology&city=Nagpur&verifiedOnly=true`, {
    headers: { Authorization: `Bearer ${patient1Token}` },
  });
  assert.equal(res.status, 200);
  const doctors: any = await res.json();
  assert.ok(Array.isArray(doctors));
  assert.ok(doctors.length >= 1);
  assert.equal(doctors[0].specialization, 'Cardiology');
  assert.ok(doctors[0].isVerified);
  assert.ok(doctors[0].registrationNumber);
});

test('2.2. Patient retrieves personal appointment history enriched with doctor and hospital info', async () => {
  const res = await fetch(`${baseUrl}/api/v1/appointments/my`, {
    headers: { Authorization: `Bearer ${patient1Token}` },
  });
  assert.equal(res.status, 200);
  const appointments: any = await res.json();
  assert.ok(Array.isArray(appointments));
  assert.ok(appointments.length >= 2, 'Patient should see both appointments');
  const dNames = appointments.map((a: any) => a.doctor?.name);
  assert.ok(dNames.some((n: string) => n && n.includes('Rajesh')));
  assert.ok(dNames.some((n: string) => n && n.includes('Anita')));
});

test('2.3. Patient shares relevant medical information and configures profile consent', async () => {
  const res = await fetch(`${baseUrl}/api/v1/emergency-profile`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${patient1Token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      bloodGroup: 'O_POSITIVE',
      allergies: 'Penicillin, Sulfonamides',
      medicalConditions: 'Mild Hypertension, Type 2 Borderline Diabetes',
      currentMedications: 'Amlodipine 5mg OD, Metformin 500mg BD',
      medicalNotes: 'Attending physician Dr. Rajesh Sharma for cardiac evaluation',
      consentEmergencySharing: true,
    }),
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.equal(data.profile?.bloodGroup, 'O_POSITIVE');
  assert.ok(data.profile?.allergies.includes('Sulfonamides'));
});

// ============================================================================
// SECTION 3: DOCTOR ROLE WORKFLOWS
// ============================================================================

test('3.1. Doctor manages professional practice profile', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctor/profile`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${doctor1Token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      bio: 'Senior Consultant Cardiologist with 18+ years of experience in invasive cardiology.',
      clinicAddress: 'Room 204, OPD Complex, GMCH Nagpur, Maharashtra',
      consultationFee: 700,
      languagesSpoken: ['English', 'Hindi', 'Marathi'],
    }),
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.equal(data.doctor?.consultationFee, 700);
  assert.ok(data.doctor?.languagesSpoken.includes('Marathi'));
});

test('3.2. Doctor accesses authorized patient information and triggers DPDP access log', async () => {
  // Doctor 1 accesses Patient 1 (who booked patient1Appointment1Id with Doctor 1)
  const res = await fetch(`${baseUrl}/api/v1/doctor/patients/${patient1Id}`, {
    headers: { Authorization: `Bearer ${doctor1Token}` },
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.equal(data.patient?.id, patient1Id);
  assert.ok(data.patient?.medicalProfile?.bloodGroup === 'O_POSITIVE');
  assert.ok(data.accessAuditRecorded, 'DPDP Act 2023 access audit log must be recorded');
});

test('3.3. Patient reviews doctor access audit log under DPDP Act 2023', async () => {
  const res = await fetch(`${baseUrl}/api/v1/emergency-profile/doctor-access-logs`, {
    headers: { Authorization: `Bearer ${patient1Token}` },
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.ok(data.logs.length >= 1, 'Patient should see doctor chart inspection event');
  assert.ok(data.logs[0].doctor?.name.includes('Rajesh') || data.logs[0].doctorId === doctor1Id);
});

test('3.4. Doctor advances appointment status to CONFIRMED and CHECKED_IN', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctor/appointments/${patient1Appointment1Id}/status`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${doctor1Token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      status: 'CHECKED_IN',
      notes: 'Patient arrived at GMCH Cardiology OPD reception.',
    }),
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.equal(data.appointment?.status, 'CHECKED_IN');
});

test('3.5. Doctor records clinical consultation notes and prescriptions (completes appointment)', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctor/consultations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${doctor1Token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      appointmentId: patient1Appointment1Id,
      patientId: patient1Id,
      diagnosis: 'Essential Hypertension Stage 1 with Stress Exertion',
      clinicalNotes: 'ECG normal sinus rhythm. S1/S2 audible, no murmurs. Advised lifestyle modification.',
      symptoms: 'Occasional chest tightness on physical strain',
      vitals: {
        bpSystolic: 138,
        bpDiastolic: 88,
        pulseRate: 74,
        temperature: 98.4,
        spo2: 99,
        weightKg: 72,
      },
      prescriptions: [
        { medicineName: 'Telmisartan', dosage: '40mg', frequency: '1-0-0', duration: '30 days', instructions: 'After breakfast' },
        { medicineName: 'Aspirin', dosage: '75mg', frequency: '0-0-1', duration: '30 days', instructions: 'After dinner' },
      ],
      followUpDate: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      followUpNotes: 'Review in OPD with fasting lipid profile and serum creatinine in 4 weeks.',
    }),
  });
  assert.equal(res.status, 201);
  const data: any = await res.json();
  assert.ok(data.consultation?.id);
  assert.equal(data.consultation?.diagnosis, 'Essential Hypertension Stage 1 with Stress Exertion');

  // Verify appointment auto-completed
  const appt = await prisma.appointment.findUnique({ where: { id: patient1Appointment1Id } });
  assert.equal(appt?.status, AppointmentStatus.COMPLETED);
});

test('3.6. Patient retrieves completed consultation summary and digital prescription', async () => {
  const res = await fetch(`${baseUrl}/api/v1/appointments/${patient1Appointment1Id}/consultation`, {
    headers: { Authorization: `Bearer ${patient1Token}` },
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.equal(data.consultation?.diagnosis, 'Essential Hypertension Stage 1 with Stress Exertion');
  assert.equal(data.consultation?.prescriptions?.length, 2);
  assert.equal(data.consultation?.prescriptions[0].medicineName, 'Telmisartan');
});

// ============================================================================
// SECTION 4: HOSPITAL ROLE WORKFLOWS
// ============================================================================

test('4.1. Hospital Admin manages hospital profile and emergency facilities', async () => {
  const res = await fetch(`${baseUrl}/api/v1/hospitals/profile/current`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${hospitalAdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contactNumber: '+917122744401',
      emergencyDeskPhone: '+917122744499',
      supportedFacilities: [
        '24x7 Emergency ER',
        'Level 1 Trauma Care Unit',
        'Cath Lab & Advanced Cardiac Resuscitation',
        'Blood Bank Access',
      ],
      operatingHours: {
        emergency: '24x7 Continuous Emergency Active',
        opd: '09:00 AM - 05:00 PM (Mon - Sat)',
        traumaDesk: '24x7 Rapid Resuscitation Standby',
      },
    }),
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  const facilities = data.hospital?.configuredCategories?.supportedFacilities || data.hospital?.supportedFacilities || [];
  assert.ok(facilities.includes('Level 1 Trauma Care Unit'));
});

test('4.2. Hospital Admin invites and verifies a new specialist doctor to facility', async () => {
  const res = await fetch(`${baseUrl}/api/v1/hospitals/doctors/invite`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${hospitalAdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'Dr. Ramesh Khadse',
      specialization: 'Neurology',
      qualifications: 'MBBS, MD, DM (Neurology)',
      experienceYears: 14,
      consultationFee: 800,
      registrationNumber: 'MMC/2010/05/2241',
      department: 'Comprehensive Stroke & Neurology Center',
      notes: 'Invited by Medical Superintendent for Stroke Resuscitation Unit',
    }),
  });
  assert.equal(res.status, 201);
  const data: any = await res.json();
  assert.equal(data.doctor?.name, 'Dr. Ramesh Khadse');
  assert.equal(data.affiliation?.affiliationStatus, 'APPROVED');
  assert.equal(data.affiliation?.department, 'Comprehensive Stroke & Neurology Center');
});

test('4.3. Hospital Admin lists all hospital-associated doctors (staff & visiting)', async () => {
  const res = await fetch(`${baseUrl}/api/v1/hospitals/my-doctors`, {
    headers: { Authorization: `Bearer ${hospitalAdminToken}` },
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.ok(data.doctors.length >= 2);
  const names = data.doctors.map((d: any) => d.name);
  assert.ok(names.some((n: string) => n.includes('Rajesh')));
  assert.ok(names.some((n: string) => n.includes('Ramesh Khadse')));
});

test('4.4. Hospital Admin generates OPD consultation slots for associated doctor', async () => {
  const slotDate = new Date(Date.now() + 48 * 3600 * 1000).toISOString().split('T')[0];
  const res = await fetch(`${baseUrl}/api/v1/hospitals/doctors/${doctor1Id}/slots`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${hospitalAdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      date: slotDate,
      startTime: '14:00',
      endTime: '15:00',
      maxPatients: 6,
      slotDurationMinutes: 15,
    }),
  });
  assert.equal(res.status, 201);
  const data: any = await res.json();
  assert.ok(data.slot?.id);
  assert.equal(data.slot?.startTime, '14:00');
});

test('4.5. Hospital Admin views facility appointments and manages queue status', async () => {
  const res = await fetch(`${baseUrl}/api/v1/hospitals/appointments`, {
    headers: { Authorization: `Bearer ${hospitalAdminToken}` },
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.ok(data.appointments.length >= 1);
  assert.equal(data.appointments[0].hospitalId, hospital1Id);
});

test('4.6. Hospital coordinates inbound emergency case with bay allocation', async () => {
  // Create an inbound emergency request targeting GMCH
  const emergencyReq = await prisma.emergencyRequest.create({
    data: {
      patientId: patient1Id,
      hospitalId: hospital1Id,
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      category: 'CARDIAC',
      urgencyLevel: 'CRITICAL',
      status: RequestStatus.IN_TRANSIT,
    },
  });

  const res = await fetch(`${baseUrl}/api/v1/hospitals/requests/${emergencyReq.id}/acknowledge`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${hospitalAdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      assignedBay: 'Trauma Resuscitation Bay ER-01',
      notes: 'Cath lab on standby. Interventional cardiology team alerted.',
    }),
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.ok(data.success);
  assert.equal(data.acknowledgment?.handoverStatus || data.request?.hospitalHandoverStatus, 'ACKNOWLEDGED');
});

// ============================================================================
// SECTION 5: ADMIN ROLE WORKFLOWS
// ============================================================================

test('5.1. Super Admin verifies hospitals and reviews pending institutional registrations', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/hospitals/pending`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.ok(data.hospitals !== undefined);
});

test('5.2. Super Admin reviews doctor credentials and updates verification status', async () => {
  // Super Admin reviews Dr. Ramesh Khadse
  const doc = await prisma.doctor.findFirst({ where: { name: { contains: 'Khadse' } } });
  assert.ok(doc, 'Dr. Ramesh Khadse should exist in DB');

  const res = await fetch(`${baseUrl}/api/v1/admin/doctors/${doc.id}/review`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${superAdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      verificationStatus: 'VERIFIED_PARTNER',
      bookingEnabled: true,
      reviewNotes: 'Verified against Maharashtra Medical Council active register MMC/2010/05/2241.',
    }),
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.equal(data.doctor?.verificationStatus, 'VERIFIED_PARTNER');
  assert.equal(data.doctor?.bookingEnabled, true);
});

test('5.3. Super Admin manages platform roles and updates user account', async () => {
  const testUser = await prisma.user.create({
    data: {
      name: 'Dr. Junior Resident',
      email: 'junior.resident@test.dev',
      passwordHash: 'hash',
      role: Role.PATIENT,
      isActive: true,
    },
  });

  const res = await fetch(`${baseUrl}/api/v1/admin/users/${testUser.id}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${superAdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      role: Role.DOCTOR,
      isActive: true,
    }),
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.equal(data.role || data.user?.role, Role.DOCTOR);
});

test('5.4. Super Admin inspects system activity and medical record access audit logs', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/medical-access-audit-logs`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(res.status, 200);
  const data: any = await res.json();
  assert.ok(data.logs.length >= 1, 'Super Admin should see medical access audit records');
});

test('5.5. Verification Dispute Lifecycle: Filing, Super Admin review and resolution', async () => {
  // Step 1: Doctor 1 files a verification dispute regarding an initial credential review
  const disputeRes = await fetch(`${baseUrl}/api/v1/verification/disputes`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${doctor1Token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      entityType: 'DOCTOR',
      entityId: doctor1Id,
      reason: 'Disputing pending status. Maharashtra Medical Council registration MMC/2012/04/1042 was renewed and valid till 2030.',
      evidenceDocuments: ['https://mmc.gov.in/verify/MMC-2012-04-1042.pdf'],
    }),
  });
  assert.equal(disputeRes.status, 201);
  const disputeData: any = await disputeRes.json();
  assert.ok(disputeData.dispute?.id);
  assert.equal(disputeData.dispute?.status, 'OPEN');
  const disputeId = disputeData.dispute.id;

  // Step 2: Super Admin lists verification disputes
  const listRes = await fetch(`${baseUrl}/api/v1/admin/disputes`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(listRes.status, 200);
  const listData: any = await listRes.json();
  assert.ok(listData.disputes.some((d: any) => d.id === disputeId));

  // Step 3: Super Admin resolves dispute in applicant favor
  const resolveRes = await fetch(`${baseUrl}/api/v1/admin/disputes/${disputeId}/resolve`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${superAdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      status: 'RESOLVED',
      resolutionNotes: 'Verified renewal certificate with MMC council portal. Doctor verified.',
      updateVerificationState: true,
    }),
  });
  assert.equal(resolveRes.status, 200);
  const resolveData: any = await resolveRes.json();
  assert.equal(resolveData.dispute?.status, 'RESOLVED');

  // Verify doctor restored to verified partner
  const doc = await prisma.doctor.findUnique({ where: { id: doctor1Id } });
  assert.equal(doc?.verificationStatus, 'VERIFIED_PARTNER');
  assert.equal(doc?.bookingEnabled, true);
});

// ============================================================================
// SECTION 6: STRICT ROLE-BASED ACCESS CONTROL & PRIVILEGE ISOLATION
// ============================================================================

test('6.1. RBAC: Patient is rejected when attempting to access doctor workstation (HTTP 403)', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctor/appointments`, {
    headers: { Authorization: `Bearer ${patient1Token}` },
  });
  assert.equal(res.status, 403);
});

test('6.2. RBAC: Patient is rejected when attempting to access hospital administration (HTTP 403)', async () => {
  const res = await fetch(`${baseUrl}/api/v1/hospitals/beds`, {
    headers: { Authorization: `Bearer ${patient1Token}` },
  });
  assert.equal(res.status, 403);
});

test('6.3. RBAC: Patient is rejected when attempting to access Super Admin overview (HTTP 403)', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/overview`, {
    headers: { Authorization: `Bearer ${patient1Token}` },
  });
  assert.equal(res.status, 403);
});

test('6.4. Tenancy: Patient cannot access another patient appointment record (HTTP 403)', async () => {
  // Patient 2 attempts to query Patient 1 appointment
  const res = await fetch(`${baseUrl}/api/v1/appointments/${patient1Appointment1Id}`, {
    headers: { Authorization: `Bearer ${patient2Token}` },
  });
  assert.equal(res.status, 403);
});

test('6.5. RBAC: Doctor is rejected when attempting to access Super Admin overview (HTTP 403)', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/overview`, {
    headers: { Authorization: `Bearer ${doctor1Token}` },
  });
  assert.equal(res.status, 403);
});

test('6.6. Tenancy: Doctor cannot access unassigned patient medical record (HTTP 403 Forbidden)', async () => {
  // Doctor 1 attempts to query Patient 2 (who has never booked with Doctor 1)
  const res = await fetch(`${baseUrl}/api/v1/doctor/patients/${patient2Id}`, {
    headers: { Authorization: `Bearer ${doctor1Token}` },
  });
  assert.equal(res.status, 403);
  const data: any = await res.json();
  assert.equal(data.code, 'UNAUTHORIZED_PATIENT_ACCESS');
});

test('6.7. RBAC: Hospital Admin is rejected when attempting to access Super Admin overview (HTTP 403)', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/overview`, {
    headers: { Authorization: `Bearer ${hospitalAdminToken}` },
  });
  assert.equal(res.status, 403);
});

test('6.8. Tenancy: Hospital Admin cannot modify appointment of another hospital (HTTP 403)', async () => {
  // Hospital 2 admin attempts to update GMCH appointment
  const res = await fetch(`${baseUrl}/api/v1/hospitals/appointments/${patient1Appointment1Id}/status`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${hospital2AdminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status: 'CONFIRMED' }),
  });
  assert.equal(res.status, 403);
});

test('6.9. Security: Unauthenticated request to protected endpoints is rejected (HTTP 401)', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctor/profile`);
  assert.equal(res.status, 401);
});
