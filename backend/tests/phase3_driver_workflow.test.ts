process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as bcrypt from 'bcryptjs';
import {
  Role,
  VerificationState,
  AmbulanceType,
  RequestStatus,
  TripLifecycleStatus,
} from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { generateTokens } from '../src/services/tokenService';

let server: http.Server;
let baseUrl: string;

let superAdminToken: string;
let operatorAdminId: string;
let operatorAdminToken: string;
let operatorOrgId: string;
let hospitalId: string;
let hospitalAdminToken: string;
let patientToken: string;
let patientId: string;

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

  const passwordHash = bcrypt.hashSync('Phase3Password!@#123', 10);

  // 1. Super Admin
  const superAdmin = await prisma.user.create({
    data: {
      name: 'Super Admin Officer',
      email: 'admin.super@lifelink.test',
      phone: '+919900110000',
      passwordHash,
      role: Role.SUPER_ADMIN,
      isActive: true,
    },
  });
  superAdminToken = generateTokens({
    id: superAdmin.id,
    email: superAdmin.email,
    role: superAdmin.role,
    name: superAdmin.name,
  }).accessToken;

  // 2. Verified Hospital
  const hospitalAdmin = await prisma.user.create({
    data: {
      name: 'Dr. Hospital Director',
      email: 'hospital.dir@lifelink.test',
      phone: '+919900110001',
      passwordHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });
  hospitalAdminToken = generateTokens({
    id: hospitalAdmin.id,
    email: hospitalAdmin.email,
    role: hospitalAdmin.role,
    name: hospitalAdmin.name,
  }).accessToken;

  const hosp = await prisma.hospital.create({
    data: {
      name: 'Nagpur Central Trauma Care',
      address: 'Central Avenue, Sitabuldi',
      contactNumber: '+917122421111',
      city: 'Nagpur',
      state: 'Maharashtra',
      lat: 21.1466,
      lng: 79.0882,
      totalBeds: 250,
      availableBeds: 45,
      adminUserId: hospitalAdmin.id,
      verificationState: VerificationState.VERIFIED,
      isDemo: false,
    },
  });
  hospitalId = hosp.id;

  // 3. Verified Ambulance Operator
  const operatorAdmin = await prisma.user.create({
    data: {
      name: 'Fleet Logistics Director',
      email: 'fleet.dir@lifelink.test',
      phone: '+919900110002',
      passwordHash,
      role: Role.OPERATOR_ADMIN,
      isActive: true,
    },
  });
  operatorAdminId = operatorAdmin.id;
  operatorAdminToken = generateTokens({
    id: operatorAdmin.id,
    email: operatorAdmin.email,
    role: operatorAdmin.role,
    name: operatorAdmin.name,
  }).accessToken;

  const operator = await prisma.ambulanceOperator.create({
    data: {
      name: 'Vidarbha Emergency Fleet Solutions',
      tradeLicense: 'NGP-FLT-8899',
      contactPhone: '+917122409999',
      email: 'fleet.dir@lifelink.test',
      city: 'Nagpur',
      state: 'Maharashtra',
      address: 'Wardha Road, Dhantoli',
      adminUserId: operatorAdmin.id,
      verificationState: VerificationState.VERIFIED,
      isDemo: false,
    },
  });
  operatorOrgId = operator.id;

  // 4. Patient User
  const patient = await prisma.user.create({
    data: {
      name: 'Sunita Sharma',
      email: 'sunita.patient@lifelink.test',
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
      bloodGroup: 'B_POSITIVE',
      allergies: 'Penicillin, Shellfish',
      medicalNotes: 'Sensitive cardiology history. Do not expose unrelated notes.',
      consentEmergencySharing: true,
    },
  });
});

test.after(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
});

test('Phase 3 - 1: Driver Registration and initial pending state', async () => {
  const regRes = await fetch(`${baseUrl}/api/v1/auth/onboard/driver`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Rajesh Kumar Verma',
      email: 'rajesh.driver@lifelink.test',
      phone: '+919822334455',
      password: 'StrongDriverPassword#2026',
      confirmPassword: 'StrongDriverPassword#2026',
      licenseNumber: 'MH-31-20210045678',
      licenseExpiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      organizationType: 'PRIVATE_OPERATOR',
      organizationId: operatorOrgId,
    }),
  });

  assert.equal(regRes.status, 201, 'Driver registration should return 201 Created');
  const regData: any = await regRes.json();
  assert.equal(regData.status, 'success');
  assert.ok(regData.token, 'Should return access token');
  assert.equal(regData.isDispatchEligible, false, 'New driver must not be dispatch eligible immediately');
  assert.equal(regData.driverProfile.verificationState, VerificationState.PENDING_REVIEW);
});

test('Phase 3 - 2: Verified organization directory and driver KYC documents update', async () => {
  // 1. Fetch organization directory
  const orgRes = await fetch(`${baseUrl}/api/v1/onboarding/organizations`);
  assert.equal(orgRes.status, 200);
  const orgData: any = await orgRes.json();
  assert.equal(orgData.status, 'success');
  assert.ok(Array.isArray(orgData.hospitals), 'Must return hospitals list');
  assert.ok(Array.isArray(orgData.operators), 'Must return operators list');
  assert.ok(orgData.hospitals.some((h: any) => h.id === hospitalId));
  assert.ok(orgData.operators.some((o: any) => o.id === operatorOrgId));

  // 2. Register fresh driver for KYC lifecycle
  const driverLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'rajesh.driver@lifelink.test',
      password: 'StrongDriverPassword#2026',
    }),
  });
  const loginData: any = await driverLogin.json();
  const driverToken = loginData.accessToken;

  // 3. Upload KYC documents
  const docRes = await fetch(`${baseUrl}/api/v1/onboarding/driver/documents`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${driverToken}`,
    },
    body: JSON.stringify({
      licenseDoc: '/uploads/driver-license-rajesh.pdf',
      identityDoc: '/uploads/driver-aadhaar-rajesh.pdf',
      registrationDoc: '/uploads/vehicle-rc-mh31ab1234.pdf',
      insuranceDoc: '/uploads/fleet-insurance-policy.pdf',
      fitnessDoc: '/uploads/rto-fitness-certificate.pdf',
      vehicleDetails: {
        registrationNumber: 'MH-31-AB-1234',
        ambulanceType: 'ADVANCED_LIFE_SUPPORT',
      },
    }),
  });

  assert.equal(docRes.status, 200);
  const docData: any = await docRes.json();
  assert.equal(docData.status, 'success');
  assert.ok(docData.application);
  assert.equal(docData.application.status, 'SUBMITTED');
  assert.equal(docData.application.documents.identityDoc, '/uploads/driver-aadhaar-rajesh.pdf');
});

test('Phase 3 - 3: Admin Approval Workflow and Dispatch Eligibility Gating', async () => {
  const driver = await prisma.user.findFirst({ where: { email: 'rajesh.driver@lifelink.test' } });
  assert.ok(driver, 'Driver must exist');

  const driverToken = generateTokens({
    id: driver.id,
    email: driver.email,
    role: driver.role,
    name: driver.name,
  }).accessToken;

  // Unverified driver cannot go On Duty
  const failDutyRes = await fetch(`${baseUrl}/api/v1/ambulances/availability`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${driverToken}`,
    },
    body: JSON.stringify({ isAvailable: true }),
  });
  assert.equal(failDutyRes.status, 400, 'Unverified unassigned driver cannot toggle On Duty');

  // Admin reviews and approves driver
  const reviewRes = await fetch(`${baseUrl}/api/v1/onboarding/admin/drivers/${driver.id}/review`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      decision: 'APPROVED',
      reviewerNotes: 'Commercial license verified against RTO database.',
    }),
  });
  assert.equal(reviewRes.status, 200);
  const reviewData: any = await reviewRes.json();
  assert.equal(reviewData.status, 'success');
  assert.equal(reviewData.application.status, 'APPROVED');

  const updatedProfile = await prisma.driverProfile.findUnique({ where: { userId: driver.id } });
  assert.ok(updatedProfile);
  assert.equal(updatedProfile.verificationState, VerificationState.VERIFIED);
  assert.equal(updatedProfile.membershipStatus, 'APPROVED');
});

test('Phase 3 - 4: Ambulance Vehicle Registration, Capacity Metadata & Driver Assignment', async () => {
  const driver = await prisma.user.findFirst({ where: { email: 'rajesh.driver@lifelink.test' } });
  assert.ok(driver);

  // 1. Operator registers ambulance
  const ambRes = await fetch(`${baseUrl}/api/v1/sos/fleet/operator/ambulances`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${operatorAdminToken}`,
    },
    body: JSON.stringify({
      vehicleNumber: 'MH-31-EM-9988',
      ambulanceType: 'ADVANCED_LIFE_SUPPORT',
      lat: 21.1458,
      lng: 79.0882,
    }),
  });
  assert.equal(ambRes.status, 201);
  const ambulance: any = await ambRes.json();
  assert.equal(ambulance.vehicleNumber, 'MH-31-EM-9988');

  // Verify ambulance inspection returns capacity and capabilities
  const fleetRes = await fetch(`${baseUrl}/api/v1/ambulances?city=Nagpur`, {
    headers: { Authorization: `Bearer ${operatorAdminToken}` },
  });
  assert.equal(fleetRes.status, 200);
  const fleetData: any = await fleetRes.json();
  const registeredRig = fleetData.fleet.find((v: any) => v.vehicleNumber === 'MH-31-EM-9988');
  assert.ok(registeredRig, 'Registered ambulance should appear in fleet inventory');
  assert.ok(registeredRig.serviceCategory.capacityInfo, 'Must include verified capacity info');
  assert.equal(registeredRig.serviceCategory.capacityInfo.stretcherCapacity, 1);
  assert.equal(registeredRig.serviceCategory.capacityInfo.oxygenEquipped, true);

  // 2. Assign driver to ambulance
  const assignRes = await fetch(`${baseUrl}/api/v1/ambulances/${ambulance.id}/assign-driver`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${operatorAdminToken}`,
    },
    body: JSON.stringify({ driverUserId: driver.id }),
  });
  assert.equal(assignRes.status, 200);
  const assignData: any = await assignRes.json();
  assert.equal(assignData.status, 'success');

  // 3. Mark ambulance VERIFIED by admin
  await prisma.ambulance.update({
    where: { id: ambulance.id },
    data: {
      verificationState: VerificationState.VERIFIED,
      verificationStatus: 'APPROVED',
      isAvailable: true,
    },
  });

  // Now driver duty check passes
  const driverToken = generateTokens({
    id: driver.id,
    email: driver.email,
    role: driver.role,
    name: driver.name,
  }).accessToken;

  const dutyRes = await fetch(`${baseUrl}/api/v1/ambulances/availability`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${driverToken}`,
    },
    body: JSON.stringify({ isAvailable: true }),
  });
  assert.equal(dutyRes.status, 200);
});

test('Phase 3 - 5: End-to-End Dispatch, Atomic Offer Accept, Lifecycle Transition & History', async () => {
  const driver = await prisma.user.findFirst({ where: { email: 'rajesh.driver@lifelink.test' } });
  const ambulance = await prisma.ambulance.findFirst({ where: { vehicleNumber: 'MH-31-EM-9988' } });
  assert.ok(driver && ambulance);

  const driverToken = generateTokens({
    id: driver.id,
    email: driver.email,
    role: driver.role,
    name: driver.name,
  }).accessToken;

  // 1. Patient requests emergency SOS
  const sosRes = await fetch(`${baseUrl}/api/v1/sos/request`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${patientToken}`,
    },
    body: JSON.stringify({
      pickupLat: 21.149,
      pickupLng: 79.085,
      pickupAddress: 'Dharampeth Main Road, Nagpur',
      destinationHospitalId: hospitalId,
      ambulanceType: 'ADVANCED_LIFE_SUPPORT',
    }),
  });
  assert.ok([200, 201].includes(sosRes.status), `SOS request should return 200 or 201 (got ${sosRes.status})`);
  const sosData: any = await sosRes.json();
  const requestId = sosData.request.id;

  // 2. Dispatch attempt offer created for our driver
  const attempt = await prisma.dispatchAttempt.create({
    data: {
      requestId,
      driverId: driver.id,
      ambulanceId: ambulance.id,
      distanceKm: 2.1,
      status: 'OFFERED',
      expiresAt: new Date(Date.now() + 45000),
    },
  });

  // 3. Driver accepts offer atomically
  const acceptRes = await fetch(`${baseUrl}/api/v1/sos/offers/${attempt.id}/accept`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${driverToken}`,
    },
  });
  assert.equal(acceptRes.status, 200);
  const acceptData: any = await acceptRes.json();
  assert.ok(acceptData.trip, 'Should return active trip');
  const tripId = acceptData.trip.id;

  // 4. Clinical Privacy Minimization verification on driver dashboard
  const dashRes = await fetch(`${baseUrl}/api/v1/sos/driver/dashboard`, {
    headers: { Authorization: `Bearer ${driverToken}` },
  });
  assert.equal(dashRes.status, 200);
  const dashData: any = await dashRes.json();
  assert.ok(dashData.activeTrip, 'Driver dashboard must return activeTrip');
  assert.equal(dashData.activeTrip.request.patient.patientProfile.bloodGroup, 'B_POSITIVE');
  assert.equal(dashData.activeTrip.request.patient.patientProfile.allergies, 'Penicillin, Shellfish');
  assert.equal(
    dashData.activeTrip.request.patient.patientProfile.medicalNotes,
    undefined,
    'Sensitive medical notes must NOT be exposed to driver'
  );

  // 5. Active duty GPS telemetry upload
  const gpsRes = await fetch(`${baseUrl}/api/v1/sos/trips/${tripId}/location`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${driverToken}`,
    },
    body: JSON.stringify({
      lat: 21.1475,
      lng: 79.0865,
      gpsAccuracy: 8,
      speedKmH: 34,
    }),
  });
  assert.equal(gpsRes.status, 200);

  // 6. Transition stages: AMBULANCE_ARRIVING -> PATIENT_PICKED_UP -> IN_TRANSIT -> AT_DESTINATION -> COMPLETED
  const stages: TripLifecycleStatus[] = [
    TripLifecycleStatus.AMBULANCE_ARRIVING,
    TripLifecycleStatus.PATIENT_PICKED_UP,
    TripLifecycleStatus.IN_TRANSIT,
    TripLifecycleStatus.AT_DESTINATION,
    TripLifecycleStatus.COMPLETED,
  ];

  for (const st of stages) {
    const stRes = await fetch(`${baseUrl}/api/v1/sos/trips/${tripId}/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify({ status: st }),
    });
    assert.equal(stRes.status, 200, `Stage ${st} update should succeed`);
  }

  // 7. Check Driver History: verified completed run with patient PHI stripped
  const histRes = await fetch(`${baseUrl}/api/v1/requests/history?includeAll=true`, {
    headers: { Authorization: `Bearer ${driverToken}` },
  });
  assert.equal(histRes.status, 200);
  const histList: any = await histRes.json();
  assert.ok(Array.isArray(histList), 'Must return array of completed trips');
  const completedRun = histList.find((h: any) => h.id === requestId);
  assert.ok(completedRun, 'Completed emergency must appear in driver trip history');
  assert.equal(completedRun.status, RequestStatus.COMPLETED);
  assert.equal(completedRun.patient.name, 'Sunita Sharma');
  assert.equal(completedRun.patient.patientProfile, undefined, 'History must not expose patient clinical profile');
});
