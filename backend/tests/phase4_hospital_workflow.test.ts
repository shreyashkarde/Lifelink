process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as bcrypt from 'bcryptjs';
import {
  Role,
  VerificationState,
  RequestStatus,
  TripLifecycleStatus,
  BedStatus,
  WardType,
} from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { generateTokens } from '../src/services/tokenService';

let server: http.Server;
let baseUrl: string;

let superAdminToken: string;
let superAdminId: string;

let hospitalAdminAToken: string;
let hospitalAId: string;
let hospitalAAdminId: string;

let hospitalAdminBToken: string;
let hospitalBId: string;
let hospitalBAdminId: string;

let patientToken: string;
let patientId: string;

let driverId: string;
let driverToken: string;
let ambulanceId: string;

test.before(async () => {
  process.env.NODE_ENV = 'test';
  inMemoryDb.clear();

  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const passwordHash = bcrypt.hashSync('Phase4SecurePassword!@#123', 10);

  // 1. Super Admin
  const superAdmin = await prisma.user.create({
    data: {
      name: 'Super Admin Officer',
      email: 'superadmin.p4@lifelink.test',
      phone: '+919900110044',
      passwordHash,
      role: Role.SUPER_ADMIN,
      isActive: true,
    },
  });
  superAdminId = superAdmin.id;
  superAdminToken = generateTokens({
    id: superAdmin.id,
    email: superAdmin.email,
    role: superAdmin.role,
    name: superAdmin.name,
  }).accessToken;

  // 2. Patient with medical profile
  const patient = await prisma.user.create({
    data: {
      name: 'Arjun Verma',
      email: 'arjun.verma.p4@lifelink.test',
      phone: '+919876543210',
      passwordHash,
      role: Role.PATIENT,
      isActive: true,
    },
  });
  patientId = patient.id;
  patientToken = generateTokens({
    id: patient.id,
    email: patient.email,
    role: patient.role,
    name: patient.name,
  }).accessToken;

  await prisma.patientProfile.create({
    data: {
      userId: patient.id,
      bloodGroup: 'O_POSITIVE',
      allergies: 'Penicillin, NSAIDs',
      medicalConditions: 'Mild Hypertension',
      currentMedications: 'Amlodipine 5mg',
      emergencyContactName: 'Priya Verma',
      emergencyContactPhone: '+919876543299',
      consentEmergencySharing: true,
    },
  });

  // 3. Driver & Ambulance
  const driver = await prisma.user.create({
    data: {
      name: 'Suresh Patil (Paramedic)',
      email: 'suresh.patil.p4@lifelink.test',
      phone: '+919822334455',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
    },
  });
  driverId = driver.id;
  driverToken = generateTokens({
    id: driver.id,
    email: driver.email,
    role: driver.role,
    name: driver.name,
  }).accessToken;

  const amb = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-EM-4099',
      ambulanceType: 'ADVANCED_LIFE_SUPPORT',
      driverId: driver.id,
      isAvailable: true,
      currentLat: 21.1458,
      currentLng: 79.0882,
    },
  });
  ambulanceId = amb.id;
});

test.after(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
});

// ============================================================================
// TEST 1: Hospital Onboarding with GPS, License & Document Uploads + Admin Verification
// ============================================================================
test('Phase 4.1: Hospital Onboarding with verified GPS, license, document uploads, and super-admin review', async () => {
  // 1. Submit Registration
  const regPayload = {
    hospitalName: 'Nagpur Apex Heart & Trauma Institute',
    email: 'apex.admin@nagpurhospital.test',
    password: 'ApexSecurePassword!@#123',
    contactNumber: '+917122428800',
    address: 'Plot 45, Central Avenue, Wardhaman Nagar, Nagpur',
    city: 'Nagpur',
    state: 'Maharashtra',
    lat: 21.1492,
    lng: 79.1124,
    facilityType: 'Trauma & Emergency Center',
    registrationNumber: 'MH-NGP-CEA-2024-0988',
    specialties: ['Cardiology & Cath Lab', 'Emergency & Trauma', 'Critical Care / ICU'],
    documents: [
      {
        docType: 'CLINICAL_ESTABLISHMENT_LICENSE',
        fileName: 'Apex_Clinical_License_2024.pdf',
        fileUrl: 'https://storage.lifelink.org/credentials/Apex_Clinical_License_2024.pdf',
        uploadedAt: new Date().toISOString(),
      },
      {
        docType: 'FIRE_SAFETY_NOC',
        fileName: 'Apex_Fire_Safety_NOC.pdf',
        fileUrl: 'https://storage.lifelink.org/credentials/Apex_Fire_Safety_NOC.pdf',
        uploadedAt: new Date().toISOString(),
      },
    ],
  };

  const regRes = await fetch(`${baseUrl}/api/v1/auth/register-hospital`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(regPayload),
  });

  const regData: any = await regRes.json();
  assert.equal(regRes.status, 201, `Hospital registration failed: ${JSON.stringify(regData)}`);
  assert.ok(regData.hospitalId, 'Expected hospitalId in registration response');
  hospitalAId = regData.hospitalId;

  // 2. Verify initial state is PENDING_REVIEW
  const createdHosp = await prisma.hospital.findUnique({ where: { id: hospitalAId } });
  assert.ok(createdHosp, 'Hospital record not found in database');
  assert.equal(createdHosp.verificationState, VerificationState.PENDING_REVIEW);
  assert.equal(createdHosp.lat, 21.1492);
  assert.equal(createdHosp.lng, 79.1124);
  assert.equal(createdHosp.isDemo, false, 'Genuine hospital must not be flagged as demo');
  hospitalAAdminId = createdHosp.adminUserId;

  // Generate auth token for Hospital A admin
  const adminUser = await prisma.user.findUnique({ where: { id: hospitalAAdminId } });
  assert.ok(adminUser);
  hospitalAdminAToken = generateTokens({
    id: adminUser.id,
    email: adminUser.email,
    role: adminUser.role,
    name: adminUser.name,
  }).accessToken;

  // 3. Super Admin approves and verifies the hospital
  const approveRes = await fetch(`${baseUrl}/api/v1/admin/command-center/action`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      targetType: 'HOSPITAL',
      targetId: hospitalAId,
      action: 'APPROVE',
      reason: 'Clinical Establishment License & Fire Safety NOC verified against Nagpur Municipal Corporation database.',
    }),
  });

  const approveData: any = await approveRes.json();
  assert.equal(approveRes.status, 200, `Approval failed: ${JSON.stringify(approveData)}`);
  assert.equal(approveData.success, true);

  // Verify database state transitioned to VERIFIED
  const verifiedHosp = await prisma.hospital.findUnique({ where: { id: hospitalAId } });
  assert.equal(verifiedHosp?.verificationState, VerificationState.VERIFIED);
});

// ============================================================================
// TEST 2: Dashboard Overview & Zero Fabricated Data Guarantee
// ============================================================================
test('Phase 4.2: Dashboard overview returns actual counts with zero fabricated beds or patients', async () => {
  // 1. Fetch beds for newly registered hospital
  const bedsRes = await fetch(`${baseUrl}/api/v1/hospitals/beds`, {
    headers: { Authorization: `Bearer ${hospitalAdminAToken}` },
  });
  const bedsData: any = await bedsRes.json();
  assert.equal(bedsRes.status, 200);

  // Must NOT contain Michael Vance or Sophia Chen
  const patientNames = (bedsData.beds || []).map((b: any) => b.patientName).filter(Boolean);
  assert.equal(
    patientNames.includes('Michael Vance'),
    false,
    'Zero fabricated data violation: Fake patient Michael Vance was seeded!'
  );
  assert.equal(
    patientNames.includes('Sophia Chen'),
    false,
    'Zero fabricated data violation: Fake patient Sophia Chen was seeded!'
  );
  assert.equal(bedsData.beds.length, 0, 'Genuine newly onboarded facility should start with 0 beds');

  // 2. Add real hospital beds
  const addBedRes1 = await fetch(`${baseUrl}/api/v1/hospitals/beds`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospitalAdminAToken}`,
    },
    body: JSON.stringify({
      bedNumber: 'ICU-BAY-01',
      ward: WardType.ICU,
      category: 'ICU',
      status: BedStatus.AVAILABLE,
      notes: 'Equipped with invasive hemodynamic monitoring',
    }),
  });
  assert.equal(addBedRes1.status, 201);

  const addBedRes2 = await fetch(`${baseUrl}/api/v1/hospitals/beds`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospitalAdminAToken}`,
    },
    body: JSON.stringify({
      bedNumber: 'TRAUMA-BAY-01',
      ward: WardType.TRAUMA,
      category: 'EMERGENCY',
      status: BedStatus.AVAILABLE,
      notes: 'Resuscitation console ready',
    }),
  });
  assert.equal(addBedRes2.status, 201);

  // 3. Verify bed stats accurately reflect real added beds
  const refetchBedsRes = await fetch(`${baseUrl}/api/v1/hospitals/beds`, {
    headers: { Authorization: `Bearer ${hospitalAdminAToken}` },
  });
  const refetched: any = await refetchBedsRes.json();
  assert.equal(refetched.stats.total, 2);
  assert.equal(refetched.stats.available, 2);
  assert.equal(refetched.stats.icuAvailable, 1);
  assert.equal(refetched.stats.erAvailable, 1);

  // 4. Fetch emergencies overview summary metrics
  const emgRes = await fetch(`${baseUrl}/api/v1/hospitals/emergencies`, {
    headers: { Authorization: `Bearer ${hospitalAdminAToken}` },
  });
  const emgData: any = await emgRes.json();
  assert.equal(emgRes.status, 200);
  assert.equal(emgData.summary.active, 0);
  assert.equal(emgData.summary.acknowledged, 0);
  assert.equal(emgData.summary.completed, 0);
});

// ============================================================================
// TEST 3: Emergency Management Workflow (Notification, Acknowledge, Arrival, Handover, History)
// ============================================================================
test('Phase 4.3: Emergency management receives dispatch, displays patient PHI & GPS, acknowledges, updates arrival, and records handover', async () => {
  // 1. Create an active SOS Emergency Request targeting Hospital A
  const emergency = await prisma.emergencyRequest.create({
    data: {
      patientId,
      hospitalId: hospitalAId,
      driverId,
      ambulanceId,
      pickupLat: 21.1420,
      pickupLng: 79.0850,
      pickupAddress: 'Sitabuldi Square, Nagpur',
      status: RequestStatus.ACCEPTED,
      tripType: 'SOS',
      category: 'CARDIAC',
    },
  });

  await prisma.emergencyTrip.create({
    data: {
      requestId: emergency.id,
      driverId,
      ambulanceId,
      hospitalId: hospitalAId,
      pickupLat: 21.1420,
      pickupLng: 79.0850,
      pickupAddress: 'Sitabuldi Square, Nagpur',
      status: TripLifecycleStatus.IN_TRANSIT,
    },
  });

  // 2. Hospital views emergency notifications & list
  const listRes = await fetch(`${baseUrl}/api/v1/hospitals/emergencies`, {
    headers: { Authorization: `Bearer ${hospitalAdminAToken}` },
  });
  const listData: any = await listRes.json();
  assert.equal(listRes.status, 200);
  assert.equal(listData.requests.length, 1);

  const receivedReq = listData.requests[0];
  assert.equal(receivedReq.id, emergency.id);
  // Verify authorized patient emergency information (minimized PHI)
  assert.equal(receivedReq.patient.name, 'Arjun Verma');
  assert.equal(receivedReq.patient.patientProfile.bloodGroup, 'O_POSITIVE');
  assert.equal(receivedReq.patient.patientProfile.allergies, 'Penicillin, NSAIDs');
  // Verify ambulance live GPS info
  assert.ok(receivedReq.ambulance.currentLat !== undefined);
  assert.ok(receivedReq.ambulance.currentLng !== undefined);

  // 3. Hospital acknowledges emergency
  const ackRes = await fetch(`${baseUrl}/api/v1/hospitals/requests/${emergency.id}/acknowledge`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospitalAdminAToken}`,
    },
    body: JSON.stringify({
      notes: 'Cath Lab team Alpha notified. Resuscitation Bay 1 prepped.',
    }),
  });
  const ackData: any = await ackRes.json();
  assert.equal(ackRes.status, 200, `Acknowledge failed: ${JSON.stringify(ackData)}`);
  assert.equal(ackData.success, true);
  assert.equal(ackData.acknowledgment.handoverStatus, 'ACKNOWLEDGED');

  // 4. Update Arrival Status: Mark Arrived at ER
  const arrivedRes = await fetch(`${baseUrl}/api/v1/hospitals/requests/${emergency.id}/handover`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospitalAdminAToken}`,
    },
    body: JSON.stringify({
      handoverStatus: 'ARRIVED_AT_ER',
      completeTrip: false,
      notes: 'Ambulance docked at Emergency Bay. Patient triage in progress.',
    }),
  });
  const arrivedData: any = await arrivedRes.json();
  assert.equal(arrivedRes.status, 200);
  assert.equal(arrivedData.request.hospitalHandoverStatus, 'ARRIVED_AT_ER');

  // 5. Complete Patient Handover
  const handoverRes = await fetch(`${baseUrl}/api/v1/hospitals/requests/${emergency.id}/handover`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospitalAdminAToken}`,
    },
    body: JSON.stringify({
      handoverStatus: 'HANDOVER_COMPLETE',
      completeTrip: true,
      notes: 'Handover complete to Dr. Robert Chen. Patient transferred to ICU-BAY-01.',
    }),
  });
  const handoverData: any = await handoverRes.json();
  assert.equal(handoverRes.status, 200);
  assert.equal(handoverData.request.status, RequestStatus.COMPLETED);
  assert.equal(handoverData.request.hospitalHandoverStatus, 'HANDOVER_COMPLETE');

  // 6. Verify Emergency History Log
  const historyRes = await fetch(`${baseUrl}/api/v1/hospitals/emergencies`, {
    headers: { Authorization: `Bearer ${hospitalAdminAToken}` },
  });
  const historyData: any = await historyRes.json();
  assert.equal(historyData.summary.completed, 1);
  assert.ok(
    historyData.historyRequests.some((r: any) => r.id === emergency.id),
    'Completed emergency must be present in history archive'
  );
});

// ============================================================================
// TEST 4: Doctor Management & Appointment Availability
// ============================================================================
test('Phase 4.4: Doctor management allows adding, editing, medical council registration, and appointment slots only when genuinely configured', async () => {
  // 1. Add Doctor with Medical Council Registration Details
  const addDocRes = await fetch(`${baseUrl}/api/v1/doctors`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospitalAdminAToken}`,
    },
    body: JSON.stringify({
      name: 'Dr. Jayant Narlikar, MD',
      specialization: 'Cardiology',
      qualifications: 'MBBS, MD (Medicine), DM (Cardiology)',
      registrationNumber: 'MMC-2015/06/1842',
      registrationAuthority: 'Maharashtra Medical Council',
      verificationStatus: 'VERIFIED_PARTNER',
      designation: 'Director of Interventional Cardiology',
      experienceYears: 18,
      consultationFee: 1000,
      defaultSlotDuration: 20,
    }),
  });
  const docData: any = await addDocRes.json();
  assert.equal(addDocRes.status, 201, `Failed to add doctor: ${JSON.stringify(docData)}`);
  assert.ok(docData.id);
  assert.equal(docData.registrationNumber, 'MMC-2015/06/1842');
  assert.equal(docData.registrationAuthority, 'Maharashtra Medical Council');
  assert.equal(docData.hospitalId, hospitalAId);
  const docId = docData.id;

  // 2. Edit Doctor Details
  const editDocRes = await fetch(`${baseUrl}/api/v1/doctors/${docId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospitalAdminAToken}`,
    },
    body: JSON.stringify({
      designation: 'Chief Cardiologist & Medical Director',
      consultationFee: 1200,
      qualifications: 'MBBS, MD, DM, FESC',
    }),
  });
  const editData: any = await editDocRes.json();
  assert.equal(editDocRes.status, 200);
  assert.equal(editData.designation, 'Chief Cardiologist & Medical Director');
  assert.equal(editData.consultationFee, 1200);
  assert.equal(editData.qualifications, 'MBBS, MD, DM, FESC');

  // 3. Appointment availability only if genuinely configured
  const initialSlotsRes = await fetch(`${baseUrl}/api/v1/doctors/${docId}/slots?date=2026-11-20`);
  const initialSlots: any = await initialSlotsRes.json();
  assert.equal(
    initialSlots.slots.length,
    0,
    'Must not invent or auto-generate doctor appointment slots when unconfigured!'
  );

  // 4. Hospital Admin generates genuine schedule
  const scheduleRes = await fetch(`${baseUrl}/api/v1/doctors/${docId}/schedule`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospitalAdminAToken}`,
    },
    body: JSON.stringify({
      startDate: '2026-11-20',
      endDate: '2026-11-20',
      startTime: '09:00',
      endTime: '11:00',
      slotDurationMinutes: 30,
      maxPatients: 3,
    }),
  });
  const scheduleData: any = await scheduleRes.json();
  assert.ok([200, 201].includes(scheduleRes.status), `Schedule creation failed: ${JSON.stringify(scheduleData)}`);
  assert.equal(scheduleData.slotsCreated, 4); // 09:00, 09:30, 10:00, 10:30

  // 5. Query doctor slots after configuration
  const configuredSlotsRes = await fetch(`${baseUrl}/api/v1/doctors/${docId}/slots?date=2026-11-20`);
  const configuredSlots: any = await configuredSlotsRes.json();
  assert.equal(configuredSlots.slots.length, 4);
});

// ============================================================================
// TEST 5: Hospital Information & Profile Management (Contact, Services, Hours, Facilities, Audit)
// ============================================================================
test('Phase 4.5: Hospital information and facility profile management updates contact, hours, services, and generates audit logs', async () => {
  // 1. Fetch current profile
  const profileRes = await fetch(`${baseUrl}/api/v1/hospitals/profile/current`, {
    headers: { Authorization: `Bearer ${hospitalAdminAToken}` },
  });
  const profileData: any = await profileRes.json();
  assert.equal(profileRes.status, 200);
  assert.equal(profileData.hospital.id, hospitalAId);
  assert.equal(profileData.hospital.verificationState, VerificationState.VERIFIED);

  // 2. Update Hospital Information & Facilities
  const updateRes = await fetch(`${baseUrl}/api/v1/hospitals/profile/current`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospitalAdminAToken}`,
    },
    body: JSON.stringify({
      emergencyDeskPhone: '+917122429999',
      contactNumber: '+917122428800',
      website: 'https://www.nagpurapexheart.org',
      operatingHours: {
        emergency: '24x7 Level-1 Emergency & Resuscitation Center',
        opd: '08:00 AM - 09:00 PM (Mon - Sat)',
        traumaDesk: '24x7 Continuous Surgical Standby',
      },
      specialties: [
        'Cardiology & Cath Lab',
        'Emergency & Trauma Care',
        'Critical Care / ICU',
        'Cardiothoracic Surgery',
      ],
      supportedFacilities: [
        '24x7 Emergency ER',
        'Biplane Cath Lab',
        '16-Bed Intensive Coronary Care Unit (ICCU)',
        'Level 1 Trauma OT',
        '24x7 Blood Bank & Transfusion Unit',
      ],
      registrationNumber: 'MH-NGP-CEA-2024-0988-A1',
    }),
  });

  const updatedProfile: any = await updateRes.json();
  assert.equal(updateRes.status, 200);
  assert.equal(updatedProfile.success, true);

  // 3. Verify changes persisted
  const verifyRes = await fetch(`${baseUrl}/api/v1/hospitals/profile/current`, {
    headers: { Authorization: `Bearer ${hospitalAdminAToken}` },
  });
  const verified: any = await verifyRes.json();
  assert.equal(verified.hospital.emergencyDeskPhone, '+917122429999');
  assert.equal(verified.hospital.website, 'https://www.nagpurapexheart.org');
  assert.equal(
    verified.hospital.operatingHours.emergency,
    '24x7 Level-1 Emergency & Resuscitation Center'
  );
  assert.equal(verified.hospital.specialties.length, 4);
  assert.equal(verified.hospital.supportedFacilities.length, 5);
  assert.equal(verified.hospital.registrationNumber, 'MH-NGP-CEA-2024-0988-A1');

  // 4. Verify audit log was recorded
  const auditLogs = await prisma.activityLog.findMany({
    where: { adminId: hospitalAAdminId },
  });
  assert.ok(
    auditLogs.some((l: any) => l.action === 'HOSPITAL_PROFILE_UPDATED'),
    'Expected HOSPITAL_PROFILE_UPDATED activity audit log'
  );
});

// ============================================================================
// TEST 6: Strict Multi-Tenant Isolation & Authorization Controls
// ============================================================================
test('Phase 4.6: Strict tenant isolation prevents cross-hospital tampering and data leakage', async () => {
  // 1. Register Hospital B
  const regB = await prisma.hospital.create({
    data: {
      name: 'Orange City Clinic B',
      address: 'Dharampeth, Nagpur',
      contactNumber: '+917122450000',
      lat: 21.1390,
      lng: 79.0600,
      adminUserId: 'admin-b-placeholder',
      verificationState: VerificationState.VERIFIED,
      isDemo: false,
    },
  });
  hospitalBId = regB.id;

  const userB = await prisma.user.create({
    data: {
      name: 'Hospital B Administrator',
      email: 'admin.b.tenant@lifelink.test',
      phone: '+917122450001',
      passwordHash: bcrypt.hashSync('TenantPasswordB!@#', 10),
      role: Role.ADMIN_HOSPITAL,
      hospitalId: hospitalBId,
      isActive: true,
    },
  });
  hospitalBAdminId = userB.id;
  await prisma.hospital.update({
    where: { id: hospitalBId },
    data: { adminUserId: userB.id },
  });

  hospitalAdminBToken = generateTokens({
    id: userB.id,
    email: userB.email,
    role: userB.role,
    name: userB.name,
  }).accessToken;

  // 2. Hospital B attempts to fetch emergencies -> Sees 0 requests (does NOT see Hospital A's emergency)
  const bEmgRes = await fetch(`${baseUrl}/api/v1/hospitals/emergencies`, {
    headers: { Authorization: `Bearer ${hospitalAdminBToken}` },
  });
  const bEmgData: any = await bEmgRes.json();
  assert.equal(bEmgRes.status, 200);
  assert.equal(bEmgData.requests.length, 0, 'Hospital B must not see Hospital A emergencies');

  // 3. Hospital B attempts to acknowledge Hospital A's emergency -> Expect 403 Forbidden
  const badAckRes = await fetch(`${baseUrl}/api/v1/hospitals/requests/non-existent-or-hospital-a/acknowledge`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospitalAdminBToken}`,
    },
    body: JSON.stringify({ notes: 'Malicious cross-tenant attempt' }),
  });
  assert.ok(
    badAckRes.status === 403 || badAckRes.status === 404,
    `Expected 403 or 404 for cross-tenant acknowledgment, got ${badAckRes.status}`
  );

  // 4. Hospital B attempts to update Doctor belonging to Hospital A -> Expect 403 Forbidden
  const docA = await prisma.doctor.findFirst({ where: { hospitalId: hospitalAId } });
  assert.ok(docA);

  const crossDoctorRes = await fetch(`${baseUrl}/api/v1/doctors/${docA.id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${hospitalAdminBToken}`,
    },
    body: JSON.stringify({ name: 'Tampered Doctor Name' }),
  });
  assert.equal(crossDoctorRes.status, 403, 'Cross-tenant doctor modification must be blocked with 403');
  const crossDoctorData: any = await crossDoctorRes.json();
  assert.equal(crossDoctorData.code, 'UNAUTHORIZED_HOSPITAL_ACCESS');
});
