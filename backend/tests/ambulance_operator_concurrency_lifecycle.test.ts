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
  DispatchAttemptStatus,
} from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { generateTokens } from '../src/services/tokenService';
import { atomicallyAcceptOffer } from '../src/services/dispatchEngine';
import { getDirections } from '../src/services/routingService';

let server: http.Server;
let baseUrl: string;

let superAdminToken: string;
let hospitalAdminToken: string;
let hospitalId: string;

let operatorAdminToken: string;
let operatorOrgId: string;
let operatorAdminId: string;

let driver1Id: string;
let driver1Token: string;
let driver2Id: string;
let driver2Token: string;

let ambulance1Id: string;
let ambulance2Id: string;

let patient1Id: string;
let patient1Token: string;
let patient2Id: string;
let patient2Token: string;

let concurrentReqId: string;
let winningToken: string;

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

  const passwordHash = bcrypt.hashSync('OperatorStrongSecret!2026', 10);

  // 1. Super Admin
  const superAdmin = await prisma.user.create({
    data: {
      name: 'Super Admin Compliance Officer',
      email: 'admin.super.ops@lifelink.test',
      phone: '+919900220000',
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

  // 2. Verified Base Hospital
  const hospitalAdmin = await prisma.user.create({
    data: {
      name: 'Dr. Medical Director',
      email: 'hospital.ops@lifelink.test',
      phone: '+919900220001',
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
      name: 'Orange City Apex Trauma Center',
      address: 'Medical Square, Nagpur',
      contactNumber: '+917122700000',
      city: 'Nagpur',
      state: 'Maharashtra',
      lat: 21.1355,
      lng: 79.0955,
      totalBeds: 300,
      availableBeds: 50,
      adminUserId: hospitalAdmin.id,
      verificationState: VerificationState.VERIFIED,
      isDemo: false,
    },
  });
  hospitalId = hosp.id;

  // 3. Patients
  const patient1 = await prisma.user.create({
    data: {
      name: 'Anjali Deshmukh',
      email: 'anjali.patient@lifelink.test',
      phone: '+919876540001',
      passwordHash,
      role: Role.PATIENT,
      isActive: true,
    },
  });
  patient1Id = patient1.id;
  patient1Token = generateTokens({
    id: patient1.id,
    email: patient1.email,
    role: patient1.role,
    name: patient1.name,
  }).accessToken;

  await prisma.patientProfile.create({
    data: {
      userId: patient1.id,
      bloodGroup: 'O_POSITIVE',
      allergies: 'None',
      consentEmergencySharing: true,
    },
  });

  const patient2 = await prisma.user.create({
    data: {
      name: 'Rohan Kulkarni',
      email: 'rohan.patient@lifelink.test',
      phone: '+919876540002',
      passwordHash,
      role: Role.PATIENT,
      isActive: true,
    },
  });
  patient2Id = patient2.id;
  patient2Token = generateTokens({
    id: patient2.id,
    email: patient2.email,
    role: patient2.role,
    name: patient2.name,
  }).accessToken;
});

test.after(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
});

test('1. Operator Registration & Authentication: Private Operator Onboarding', async () => {
  const onboardRes = await fetch(`${baseUrl}/api/v1/auth/onboard/operator`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      operatorName: 'Vidarbha Quick Response EMS',
      tradeLicense: 'MH-NGP-EMS-2026',
      contactPhone: '+917122998877',
      email: 'director@quickresponseems.in',
      address: 'Central Avenue, Sitabuldi, Nagpur',
      city: 'Nagpur',
      state: 'Maharashtra',
      adminName: 'Sameer Wankhede',
      password: 'OperatorStrongPassword!2026',
      confirmPassword: 'OperatorStrongPassword!2026',
    }),
  });

  assert.equal(onboardRes.status, 201, 'Operator onboarding must return 201 Created');
  const onboardData: any = await onboardRes.json();
  assert.equal(onboardData.status, 'success');
  assert.ok(onboardData.token);
  assert.ok(onboardData.operator);
  assert.equal(onboardData.operator.name, 'Vidarbha Quick Response EMS');
  assert.equal(onboardData.operator.verificationState, VerificationState.PENDING_REVIEW);

  operatorAdminId = onboardData.user.id;
  operatorOrgId = onboardData.operator.id;
  operatorAdminToken = onboardData.token;

  // Verify direct login with operator credentials
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'director@quickresponseems.in',
      password: 'OperatorStrongPassword!2026',
    }),
  });

  assert.equal(loginRes.status, 200);
  const loginData: any = await loginRes.json();
  assert.equal(loginData.user.role, Role.OPERATOR_ADMIN);
  assert.equal(loginData.user.operatorId, operatorOrgId);

  // Admin approves operator verification
  await prisma.ambulanceOperator.update({
    where: { id: operatorOrgId },
    data: { verificationState: VerificationState.VERIFIED },
  });
});

test('2. Fleet Management: Ambulance Registration & Driver Roster Assignment', async () => {
  // 1. Operator registers Ambulance 1 (ALS)
  const amb1Res = await fetch(`${baseUrl}/api/v1/sos/fleet/operator/ambulances`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${operatorAdminToken}`,
    },
    body: JSON.stringify({
      vehicleNumber: 'MH-31-OP-1001',
      ambulanceType: 'ADVANCED_LIFE_SUPPORT',
      lat: 21.146,
      lng: 79.088,
    }),
  });
  assert.equal(amb1Res.status, 201);
  const amb1: any = await amb1Res.json();
  ambulance1Id = amb1.id;

  // 2. Operator registers Ambulance 2 (BLS)
  const amb2Res = await fetch(`${baseUrl}/api/v1/sos/fleet/operator/ambulances`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${operatorAdminToken}`,
    },
    body: JSON.stringify({
      vehicleNumber: 'MH-31-OP-1002',
      ambulanceType: 'BASIC_LIFE_SUPPORT',
      lat: 21.155,
      lng: 79.095,
    }),
  });
  assert.equal(amb2Res.status, 201);
  const amb2: any = await amb2Res.json();
  ambulance2Id = amb2.id;

  // 3. Register Driver 1 and Driver 2 affiliated with Operator
  const regD1Res = await fetch(`${baseUrl}/api/v1/auth/onboard/driver`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Nitin Gadgil',
      email: 'nitin.d1@quickresponseems.in',
      phone: '+919822110011',
      password: 'DriverPassword!2026',
      confirmPassword: 'DriverPassword!2026',
      licenseNumber: 'MH-31-DL-2022001',
      licenseExpiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      organizationType: 'PRIVATE_OPERATOR',
      organizationId: operatorOrgId,
    }),
  });
  assert.equal(regD1Res.status, 201);
  const d1Data: any = await regD1Res.json();
  driver1Id = d1Data.user.id;
  driver1Token = d1Data.token;

  const regD2Res = await fetch(`${baseUrl}/api/v1/auth/onboard/driver`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Vijay Deshpande',
      email: 'vijay.d2@quickresponseems.in',
      phone: '+919822110022',
      password: 'DriverPassword!2026',
      confirmPassword: 'DriverPassword!2026',
      licenseNumber: 'MH-31-DL-2022002',
      licenseExpiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      organizationType: 'PRIVATE_OPERATOR',
      organizationId: operatorOrgId,
    }),
  });
  assert.equal(regD2Res.status, 201);
  const d2Data: any = await regD2Res.json();
  driver2Id = d2Data.user.id;
  driver2Token = d2Data.token;

  // Approve driver profiles
  await prisma.driverProfile.update({
    where: { userId: driver1Id },
    data: {
      verificationState: VerificationState.VERIFIED,
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
    },
  });
  await prisma.driverProfile.update({
    where: { userId: driver2Id },
    data: {
      verificationState: VerificationState.VERIFIED,
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
    },
  });

  // Assign Driver 1 to Ambulance 1, Driver 2 to Ambulance 2
  const assign1Res = await fetch(`${baseUrl}/api/v1/ambulances/${ambulance1Id}/assign-driver`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${operatorAdminToken}`,
    },
    body: JSON.stringify({ driverUserId: driver1Id }),
  });
  assert.equal(assign1Res.status, 200);

  const assign2Res = await fetch(`${baseUrl}/api/v1/ambulances/${ambulance2Id}/assign-driver`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${operatorAdminToken}`,
    },
    body: JSON.stringify({ driverUserId: driver2Id }),
  });
  assert.equal(assign2Res.status, 200);

  // Approve vehicle verifications
  await prisma.ambulance.update({
    where: { id: ambulance1Id },
    data: {
      verificationState: VerificationState.VERIFIED,
      verificationStatus: 'APPROVED',
      isAvailable: true,
    },
  });
  await prisma.ambulance.update({
    where: { id: ambulance2Id },
    data: {
      verificationState: VerificationState.VERIFIED,
      verificationStatus: 'APPROVED',
      isAvailable: true,
    },
  });
});

test('3. Availability Toggle & Online/Offline Status Control', async () => {
  // Operator checks fleet inventory
  const fleetRes = await fetch(`${baseUrl}/api/v1/sos/fleet/operator`, {
    headers: { Authorization: `Bearer ${operatorAdminToken}` },
  });
  assert.equal(fleetRes.status, 200);
  const fleetData: any = await fleetRes.json();
  assert.equal(fleetData.ambulances.length, 2);
  assert.equal(fleetData.ambulances[0].isAvailable, true);

  // Operator toggles Ambulance 2 Offline via PATCH /api/v1/ambulances/:id
  const toggleOffRes = await fetch(`${baseUrl}/api/v1/ambulances/${ambulance2Id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${operatorAdminToken}`,
    },
    body: JSON.stringify({ isAvailable: false }),
  });
  assert.equal(toggleOffRes.status, 200);

  const updatedAmb2 = await prisma.ambulance.findUnique({ where: { id: ambulance2Id } });
  assert.equal(updatedAmb2?.isAvailable, false, 'Ambulance 2 should be taken offline');

  // Toggle Ambulance 2 back Online
  const toggleOnRes = await fetch(`${baseUrl}/api/v1/ambulances/${ambulance2Id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${operatorAdminToken}`,
    },
    body: JSON.stringify({ isAvailable: true }),
  });
  assert.equal(toggleOnRes.status, 200);
  const reOnAmb2 = await prisma.ambulance.findUnique({ where: { id: ambulance2Id } });
  assert.equal(reOnAmb2?.isAvailable, true);
});

test('4. Live Location Telemetry Updates with Valid Coordinates', async () => {
  // Driver 1 sends high-accuracy GPS update
  const locRes = await fetch(`${baseUrl}/api/v1/ambulances/location`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${driver1Token}`,
    },
    body: JSON.stringify({
      latitude: 21.1472,
      longitude: 79.0889,
      speedKmH: 42,
    }),
  });

  assert.equal(locRes.status, 200);
  const locData: any = await locRes.json();
  assert.equal(locData.success, true);

  const amb1 = await prisma.ambulance.findUnique({ where: { id: ambulance1Id } });
  assert.equal(amb1?.currentLat, 21.1472);
  assert.equal(amb1?.currentLng, 79.0889);
});

test('5. Dispatch Logic: Do NOT assume nearest is available; skip offline or active units', async () => {
  // Scenario: Ambulance 1 is very close to Patient (0.1km away) but is temporarily taken OFFLINE
  await prisma.ambulance.update({
    where: { id: ambulance1Id },
    data: { isAvailable: false },
  });

  // Patient 1 creates SOS request at (21.1475, 79.0890)
  const reqRes = await fetch(`${baseUrl}/api/v1/sos/request`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${patient1Token}`,
    },
    body: JSON.stringify({
      pickupLat: 21.1475,
      pickupLng: 79.089,
      pickupAddress: 'Dharampeth, Nagpur',
      category: 'GENERAL',
      requiredAmbulanceType: 'BASIC_LIFE_SUPPORT',
    }),
  });

  assert.ok([200, 201].includes(reqRes.status));
  const reqData: any = await reqRes.json();
  assert.ok(reqData.request);
  const requestId = reqData.request.id;

  // Check which ambulance received the offer:
  // Ambulance 1 was nearest, but offline. Dispatch must correctly match Ambulance 2!
  const offers = await prisma.dispatchAttempt.findMany({
    where: { requestId },
  });

  assert.equal(offers.length, 1, 'Exactly one eligible candidate should be offered');
  assert.equal(offers[0].ambulanceId, ambulance2Id, 'Offer must go to available Ambulance 2, bypassing offline Ambulance 1');

  // Restore Ambulance 1 to available
  await prisma.ambulance.update({
    where: { id: ambulance1Id },
    data: { isAvailable: true },
  });

  // Clean up test request
  await prisma.emergencyRequest.update({
    where: { id: requestId },
    data: { status: RequestStatus.CANCELLED },
  });
});

test('6. Concurrency Handling: Prevent two operators from accepting the same request', async () => {
  // Create an emergency request in SEARCHING state
  const concurrentReq = await prisma.emergencyRequest.create({
    data: {
      patientId: patient2Id,
      pickupLat: 21.145,
      pickupLng: 79.088,
      status: RequestStatus.SEARCHING,
      tripType: 'SOS',
      category: 'GENERAL',
      requiredAmbulanceType: 'BASIC_LIFE_SUPPORT',
      hospitalId,
    },
  });
  concurrentReqId = concurrentReq.id;

  // Dispatch offers to both Driver 1 and Driver 2
  const attempt1 = await prisma.dispatchAttempt.create({
    data: {
      requestId: concurrentReq.id,
      ambulanceId: ambulance1Id,
      driverId: driver1Id,
      status: DispatchAttemptStatus.OFFERED,
      distanceKm: 1.2,
      expiresAt: new Date(Date.now() + 45000),
    },
  });

  const attempt2 = await prisma.dispatchAttempt.create({
    data: {
      requestId: concurrentReq.id,
      ambulanceId: ambulance2Id,
      driverId: driver2Id,
      status: DispatchAttemptStatus.OFFERED,
      distanceKm: 1.8,
      expiresAt: new Date(Date.now() + 45000),
    },
  });

  // Both drivers execute acceptance simultaneously
  const [res1, res2] = await Promise.all([
    atomicallyAcceptOffer(attempt1.id, driver1Id),
    atomicallyAcceptOffer(attempt2.id, driver2Id),
  ]);

  // Exactly one acceptance must succeed; the other MUST fail
  const successes = [res1, res2].filter((r) => r.success);
  const failures = [res1, res2].filter((r) => !r.success);

  assert.equal(successes.length, 1, 'Only one driver can succeed in accepting the emergency');
  assert.equal(failures.length, 1, 'The competing acceptance must be rejected');

  assert.ok(
    ['REQUEST_ALREADY_ASSIGNED', 'CONCURRENCY_LOCK', 'OFFER_NOT_OFFERED'].includes(failures[0].code!),
    `Compete failure code must be REQUEST_ALREADY_ASSIGNED, CONCURRENCY_LOCK, or OFFER_NOT_OFFERED (got ${failures[0].code})`
  );

  // Verify DB state: exactly one EmergencyTrip exists
  const trips = await prisma.emergencyTrip.findMany({
    where: { requestId: concurrentReq.id },
  });
  assert.equal(trips.length, 1, 'Exactly one EmergencyTrip record must exist in DB');

  // Verify request is ACCEPTED
  const finalReq = await prisma.emergencyRequest.findUnique({
    where: { id: concurrentReq.id },
  });
  assert.equal(finalReq?.status, RequestStatus.ACCEPTED);

  // Record winning driver token
  winningToken = trips[0].driverId === driver1Id ? driver1Token : driver2Token;
});

test('7. Patient Pickup Location, OSRM Road Routing & Navigation Fallback', async () => {
  // Test valid coordinates in Nagpur
  const route = await getDirections(21.1472, 79.0889, 21.1355, 79.0955);
  assert.ok(route, 'Should return a RouteResult');
  assert.ok(route.coordinates && route.coordinates.length >= 2);
  assert.ok(parseFloat(route.distanceKm) > 0, 'Distance must be positive');

  // If OSRM is offline, verify fallback message is present and never fabricates fake duration
  if (route.isStraightLine) {
    assert.equal(route.durationMins, null, 'Straight-line fallback must have durationMins: null');
    assert.ok(route.disclaimer?.includes('unavailable') || route.warnings?.[0]?.includes('unavailable'));
  } else {
    assert.equal(route.isRoadRouting, true);
    assert.ok(typeof route.durationMins === 'number');
  }

  // Verify invalid coordinates are rejected cleanly
  await assert.rejects(
    async () => {
      await getDirections(999, 999, 21.1355, 79.0955);
    },
    /INVALID_COORDINATES/,
    'Invalid coordinates must throw error without server crash'
  );
});

test('8. Full Lifecycle Management: Advance stages & prevent cancellation after pickup', async () => {
  // Find the trip created in Test 6
  const trip = await prisma.emergencyTrip.findFirst({
    where: { requestId: concurrentReqId },
  });
  assert.ok(trip, 'Active trip should exist for accepted emergency');

  // Stage 1: AMBULANCE_ARRIVING
  const arrRes = await fetch(`${baseUrl}/api/v1/sos/trips/${trip.id}/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${winningToken}`,
    },
    body: JSON.stringify({ status: TripLifecycleStatus.AMBULANCE_ARRIVING }),
  });
  assert.equal(arrRes.status, 200);

  // Stage 2: PATIENT_PICKED_UP
  const puRes = await fetch(`${baseUrl}/api/v1/sos/trips/${trip.id}/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${winningToken}`,
    },
    body: JSON.stringify({ status: TripLifecycleStatus.PATIENT_PICKED_UP }),
  });
  assert.equal(puRes.status, 200);

  // Verification: Patient cannot cancel after PATIENT_PICKED_UP
  const cancelAttemptRes = await fetch(`${baseUrl}/api/v1/sos/${trip.requestId}/cancel`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${patient2Token}`,
    },
    body: JSON.stringify({ reason: 'Patient changed mind' }),
  });
  assert.equal(cancelAttemptRes.status, 400, 'Cancellation must be rejected once patient is on board');
  const cancelData: any = await cancelAttemptRes.json();
  assert.ok(cancelData.message?.toLowerCase().includes('cannot') || cancelData.code === 'CANCELLATION_NOT_ALLOWED');

  // Stage 3: IN_TRANSIT -> AT_DESTINATION -> COMPLETED
  const transitRes = await fetch(`${baseUrl}/api/v1/sos/trips/${trip.id}/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${winningToken}`,
    },
    body: JSON.stringify({ status: TripLifecycleStatus.IN_TRANSIT }),
  });
  assert.equal(transitRes.status, 200);

  const atDestRes = await fetch(`${baseUrl}/api/v1/sos/trips/${trip.id}/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${winningToken}`,
    },
    body: JSON.stringify({ status: TripLifecycleStatus.AT_DESTINATION }),
  });
  assert.equal(atDestRes.status, 200);

  const completeRes = await fetch(`${baseUrl}/api/v1/sos/trips/${trip.id}/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${winningToken}`,
    },
    body: JSON.stringify({ status: TripLifecycleStatus.COMPLETED }),
  });
  assert.equal(completeRes.status, 200);

  // Assigned ambulance should be freed up
  const freedAmb = await prisma.ambulance.findUnique({ where: { id: trip.ambulanceId } });
  assert.equal(freedAmb?.isAvailable, true, 'Ambulance must be available again once trip is completed');
});

test('9. Trip History: Completed and Cancelled Requests', async () => {
  // Query operator fleet past dispatches
  const opFleetRes = await fetch(`${baseUrl}/api/v1/sos/fleet/operator`, {
    headers: { Authorization: `Bearer ${operatorAdminToken}` },
  });
  assert.equal(opFleetRes.status, 200);
  const opData: any = await opFleetRes.json();
  assert.ok(Array.isArray(opData.pastRequests));
  assert.ok(opData.pastRequests.length > 0, 'Completed trip must appear in operator history');

  const completedRun = opData.pastRequests.find((r: any) => r.status === RequestStatus.COMPLETED);
  assert.ok(completedRun, 'Completed trip must be present in operator history');

  // Winning driver queries trip history
  const driverHistRes = await fetch(`${baseUrl}/api/v1/requests/history?includeAll=true`, {
    headers: { Authorization: `Bearer ${winningToken}` },
  });
  assert.equal(driverHistRes.status, 200);
  const driverHist: any = await driverHistRes.json();
  assert.ok(Array.isArray(driverHist));
  assert.ok(driverHist.some((r: any) => r.status === RequestStatus.COMPLETED));
});
