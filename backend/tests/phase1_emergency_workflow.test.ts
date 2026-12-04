process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { Server } from 'socket.io';
import * as bcrypt from 'bcryptjs';
import {
  Role,
  VerificationState,
  AmbulanceType,
  RequestStatus,
  DispatchAttemptStatus,
  TripLifecycleStatus,
} from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { setupSocketHandlers } from '../src/socket';
import { generateTokens } from '../src/services/tokenService';

let server: http.Server;
let ioServer: Server;
let baseUrl: string;

const capturedSocketEvents: Array<{ room: string; event: string; payload: any }> = [];

// Test actors
let patientId: string;
let patientToken: string;
let patient2Id: string;
let patient2Token: string;

let driver1Id: string;
let driver1Token: string;
let amb1Id: string;

let driver2Id: string;
let driver2Token: string;
let amb2Id: string;

let unverifiedDriverId: string;

let hospital1AdminId: string;
let hospital1Token: string;
let hospital1Id: string;

let hospital2AdminId: string;
let hospital2Token: string;
let hospital2Id: string;

test.before(async () => {
  process.env.NODE_ENV = 'test';
  inMemoryDb.clear();

  server = http.createServer(app);
  ioServer = new Server(server, { cors: { origin: '*' } });
  setupSocketHandlers(ioServer);

  // Spy on ioServer.to(room).emit(event, payload) cleanly for canonical realtime verification
  const origTo = ioServer.to.bind(ioServer);
  (ioServer as any).to = (room: string | string[]) => {
    const target = origTo(room);
    const roomLabel = Array.isArray(room) ? room.join(',') : room;
    const origEmit = target.emit.bind(target);
    target.emit = ((event: string, payload?: any) => {
      capturedSocketEvents.push({ room: roomLabel, event, payload });
      return origEmit(event, payload);
    }) as any;
    return target;
  };

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const passwordHash = bcrypt.hashSync('Phase1StrongPass!@#', 10);

  // Create Nagpur Pilot Service Area covering Nagpur center (21.1458, 79.0882)
  await prisma.serviceArea.create({
    data: {
      name: 'Nagpur Pilot Zone',
      city: 'Nagpur',
      state: 'Maharashtra',
      country: 'India',
      centerLat: 21.1458,
      centerLng: 79.0882,
      radiusKm: 35,
      isActive: true,
    },
  });

  // Patients
  const p1 = await prisma.user.create({
    data: {
      name: 'Aarav Sharma',
      email: 'aarav.phase1@lifelink.test',
      phone: '+919800001001',
      passwordHash,
      role: Role.PATIENT,
      isActive: true,
    },
  });
  patientId = p1.id;
  patientToken = generateTokens({ id: p1.id, email: p1.email, role: p1.role, name: p1.name }).accessToken;

  await prisma.patientProfile.create({
    data: {
      userId: p1.id,
      bloodGroup: 'B+',
      allergies: 'Penicillin',
      medicalConditions: 'Asthma',
      emergencyContactName: 'Meera Sharma',
      emergencyContactPhone: '+919800001002',
    },
  });

  const p2 = await prisma.user.create({
    data: {
      name: 'Rohan Deshmukh',
      email: 'rohan.phase1@lifelink.test',
      phone: '+919800001003',
      passwordHash,
      role: Role.PATIENT,
      isActive: true,
    },
  });
  patient2Id = p2.id;
  patient2Token = generateTokens({ id: p2.id, email: p2.email, role: p2.role, name: p2.name }).accessToken;

  // Hospital 1 (Authorized Target) & Hospital 2 (Other Tenant for Isolation Check)
  const h1Admin = await prisma.user.create({
    data: {
      name: 'Dr. Kavita Kulkarni',
      email: 'hosp1.phase1@lifelink.test',
      phone: '+919800002001',
      passwordHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });
  hospital1AdminId = h1Admin.id;

  const h1 = await prisma.hospital.create({
    data: {
      name: 'AIIMS Nagpur Trauma Center',
      address: 'MIHAN, Nagpur',
      contactNumber: '+917122000111',
      city: 'Nagpur',
      state: 'Maharashtra',
      lat: 21.149,
      lng: 79.091,
      adminUserId: h1Admin.id,
      availableBeds: 12,
      totalBeds: 30,
      verificationState: VerificationState.VERIFIED,
      isDemo: false,
    },
  });
  hospital1Id = h1.id;
  hospital1Token = generateTokens({ id: h1Admin.id, email: h1Admin.email, role: h1Admin.role, name: h1Admin.name, hospitalId: h1.id }).accessToken;

  const h2Admin = await prisma.user.create({
    data: {
      name: 'Dr. Sameer Joshi',
      email: 'hosp2.phase1@lifelink.test',
      phone: '+919800002002',
      passwordHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });
  hospital2AdminId = h2Admin.id;

  const h2 = await prisma.hospital.create({
    data: {
      name: 'Care Hospital Sitabuldi',
      address: 'Sitabuldi, Nagpur',
      contactNumber: '+917122000222',
      city: 'Nagpur',
      state: 'Maharashtra',
      lat: 21.180,
      lng: 79.110,
      adminUserId: h2Admin.id,
      availableBeds: 8,
      totalBeds: 20,
      verificationState: VerificationState.VERIFIED,
      isDemo: false,
    },
  });
  hospital2Id = h2.id;
  hospital2Token = generateTokens({ id: h2Admin.id, email: h2Admin.email, role: h2Admin.role, name: h2Admin.name, hospitalId: h2.id }).accessToken;

  // Driver 1 (Verified, Closest to pickup 21.1458, 79.0882)
  const d1 = await prisma.user.create({
    data: {
      name: 'Rajesh Verma',
      email: 'driver1.phase1@lifelink.test',
      phone: '+919800003001',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
      hospitalId: hospital1Id,
    },
  });
  driver1Id = d1.id;
  driver1Token = generateTokens({ id: d1.id, email: d1.email, role: d1.role, name: d1.name, hospitalId: hospital1Id }).accessToken;

  const dp1 = await prisma.driverProfile.create({
    data: {
      userId: d1.id,
      licenseNumber: 'MH31-2025-001',
      licenseExpiry: new Date(Date.now() + 365 * 86400 * 1000),
      verificationState: VerificationState.VERIFIED,
      organizationType: 'HOSPITAL',
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
      hospitalId: hospital1Id,
      isDemo: false,
    },
  });

  const a1 = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-LL-1001',
      ambulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
      driverId: d1.id,
      hospitalId: hospital1Id,
      isAvailable: true,
      verificationState: VerificationState.VERIFIED,
      maintenanceStatus: 'OPERATIONAL',
      currentLat: 21.1465,
      currentLng: 79.0889,
      isDemo: false,
    },
  });
  amb1Id = a1.id;

  await prisma.driverVehicleAssignment.create({
    data: {
      driverId: dp1.id,
      ambulanceId: a1.id,
      isCurrent: true,
    },
  });

  // Driver 2 (Verified, Second closest backup for escalation)
  const d2 = await prisma.user.create({
    data: {
      name: 'Vikram Pawar',
      email: 'driver2.phase1@lifelink.test',
      phone: '+919800003002',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
      hospitalId: hospital1Id,
    },
  });
  driver2Id = d2.id;
  driver2Token = generateTokens({ id: d2.id, email: d2.email, role: d2.role, name: d2.name, hospitalId: hospital1Id }).accessToken;

  const dp2 = await prisma.driverProfile.create({
    data: {
      userId: d2.id,
      licenseNumber: 'MH31-2025-002',
      licenseExpiry: new Date(Date.now() + 365 * 86400 * 1000),
      verificationState: VerificationState.VERIFIED,
      organizationType: 'HOSPITAL',
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
      hospitalId: hospital1Id,
      isDemo: false,
    },
  });

  const a2 = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-LL-1002',
      ambulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
      driverId: d2.id,
      hospitalId: hospital1Id,
      isAvailable: true,
      verificationState: VerificationState.VERIFIED,
      maintenanceStatus: 'OPERATIONAL',
      currentLat: 21.158,
      currentLng: 79.098,
      isDemo: false,
    },
  });
  amb2Id = a2.id;

  await prisma.driverVehicleAssignment.create({
    data: {
      driverId: dp2.id,
      ambulanceId: a2.id,
      isCurrent: true,
    },
  });

  // Driver 3 (Unverified - must NEVER receive offers)
  const d3 = await prisma.user.create({
    data: {
      name: 'Unverified Candidate',
      email: 'driver3.phase1@lifelink.test',
      phone: '+919800003003',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
      hospitalId: hospital1Id,
    },
  });
  unverifiedDriverId = d3.id;

  const dp3 = await prisma.driverProfile.create({
    data: {
      userId: d3.id,
      licenseNumber: 'MH31-PENDING',
      verificationState: VerificationState.PENDING_REVIEW,
      organizationType: 'HOSPITAL',
      membershipStatus: 'PENDING',
      isDispatchEligible: false,
      hospitalId: hospital1Id,
      isDemo: false,
    },
  });

  const a3 = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-UNV-999',
      ambulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
      driverId: d3.id,
      hospitalId: hospital1Id,
      isAvailable: true,
      verificationState: VerificationState.PENDING_REVIEW,
      maintenanceStatus: 'OPERATIONAL',
      currentLat: 21.1459,
      currentLng: 79.0883,
      isDemo: false,
    },
  });

  await prisma.driverVehicleAssignment.create({
    data: {
      driverId: dp3.id,
      ambulanceId: a3.id,
      isCurrent: true,
    },
  });
});

test.after(async () => {
  await new Promise<void>((resolve) => ioServer.close(() => resolve()));
  server.close();
});

async function api(path: string, method = 'GET', token?: string, body?: any): Promise<{ status: number; data: any }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  return { status: res.status, data };
}

test('Phase 1 E2E Emergency Workflow Suite', async (t) => {
  let activeRequestId = '';
  let attempt1Id = '';
  let attempt2Id = '';
  let tripId = '';

  await t.test('1. Invalid GPS coordinates & out-of-area rejection', async () => {
    const badCoords = await api('/api/v1/sos/request', 'POST', patientToken, {
      pickupLat: 190,
      pickupLng: 79.0882,
    });
    assert.equal(badCoords.status, 400);
    assert.equal(badCoords.data.code, 'INVALID_COORDINATES');

    const outsideZone = await api('/api/v1/sos/request', 'POST', patientToken, {
      pickupLat: 28.6139, // New Delhi (outside Nagpur pilot zone)
      pickupLng: 77.209,
    });
    assert.equal(outsideZone.status, 400);
    assert.equal(outsideZone.data.code, 'OUTSIDE_SERVICE_AREA');
  });

  await t.test('2. Manual / GPS fallback without device accuracy creates valid SOS & allows clean cancel before pickup', async () => {
    const manualRes = await api('/api/v1/sos/request', 'POST', patientToken, {
      pickupLat: 21.1462,
      pickupLng: 79.0885,
      pickupAddress: 'Sitabuldi Zero Mile, Nagpur',
      category: 'GENERAL',
      idempotencyKey: 'manual-cancel-test-1',
    });
    assert.equal(manualRes.status, 201);
    assert.equal(manualRes.data.request.pickupAccuracyMeters, null);
    assert.equal(manualRes.data.request.pickupAddress, 'Sitabuldi Zero Mile, Nagpur');

    // Cancel before pickup
    const cancelRes = await api(`/api/v1/sos/${manualRes.data.request.id}/cancel`, 'POST', patientToken, {
      reason: 'False alarm test',
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.request.status, RequestStatus.CANCELLED);
    assert.ok(
      capturedSocketEvents.some((e) => e.event === 'emergency_cancelled' && e.payload.requestId === manualRes.data.request.id),
      'Should emit emergency_cancelled event'
    );
  });

  await t.test('3. Patient SOS creation persists coordinates, accuracy, idempotency, and emits emergency_created + driver_notified', async () => {
    capturedSocketEvents.length = 0;
    const idemKey = 'phase1-cardiac-sos-key-001';

    const sosRes = await api('/api/v1/sos/request', 'POST', patientToken, {
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      pickupAccuracyMeters: 14.5,
      pickupAddress: 'Dharampeth, Nagpur',
      category: 'CARDIAC',
      urgencyLevel: 'CRITICAL',
      hospitalId: hospital1Id,
      idempotencyKey: idemKey,
    });

    assert.equal(sosRes.status, 201);
    assert.ok(sosRes.data.request?.id);
    activeRequestId = sosRes.data.request.id;
    assert.equal(sosRes.data.request.pickupAccuracyMeters, 14.5);
    assert.equal(sosRes.data.request.category, 'CARDIAC');
    assert.equal(sosRes.data.request.status, RequestStatus.OFFERED);

    // Idempotent replay with same key returns existing request without duplication
    const replayRes = await api('/api/v1/sos/request', 'POST', patientToken, {
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      idempotencyKey: idemKey,
    });
    assert.ok(replayRes.status === 200 || replayRes.status === 201);
    assert.equal(replayRes.data.request.id, activeRequestId);
    const matchingRequests = await prisma.emergencyRequest.findMany({
      where: { patientId, idempotencyKey: idemKey },
    });
    assert.equal(matchingRequests.length, 1, 'Idempotent replay must not create a second EmergencyRequest');

    // Duplicate trigger with different key fails with 409 single-active-request guard
    const dupRes = await api('/api/v1/sos/request', 'POST', patientToken, {
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      idempotencyKey: 'different-key-dup',
    });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.data.code, 'ACTIVE_REQUEST_EXISTS');

    // Verify canonical events emitted
    assert.ok(
      capturedSocketEvents.some((e) => e.event === 'emergency_created' && e.payload.requestId === activeRequestId),
      'Should emit emergency_created'
    );
    assert.ok(
      capturedSocketEvents.some((e) => e.event === 'driver_notified' && e.payload.requestId === activeRequestId),
      'Should emit driver_notified'
    );
  });

  await t.test('4. Only eligible verified closest driver receives offer; unverified driver excluded', async () => {
    const d1Dash = await api('/api/v1/sos/driver/dashboard', 'GET', driver1Token);
    assert.equal(d1Dash.status, 200);
    assert.equal(d1Dash.data.pendingOffers.length, 1);
    attempt1Id = d1Dash.data.pendingOffers[0].id;
    assert.equal(d1Dash.data.pendingOffers[0].requestId, activeRequestId);

    const unvAttempts = await prisma.dispatchAttempt.findMany({
      where: { requestId: activeRequestId, driverId: unverifiedDriverId },
    });
    assert.equal(unvAttempts.length, 0, 'Unverified driver must never receive a DispatchAttempt');
  });

  await t.test('5. Driver 1 reject emits driver_rejected and escalates dispatch offer to Driver 2', async () => {
    const rejectRes = await api(`/api/v1/sos/offers/${attempt1Id}/reject`, 'POST', driver1Token, {
      reason: 'Vehicle refueling',
    });
    assert.equal(rejectRes.status, 200);
    assert.ok(
      capturedSocketEvents.some((e) => e.event === 'driver_rejected' && e.payload.requestId === activeRequestId),
      'Should emit driver_rejected'
    );

    const d2Dash = await api('/api/v1/sos/driver/dashboard', 'GET', driver2Token);
    assert.equal(d2Dash.status, 200);
    assert.equal(d2Dash.data.pendingOffers.length, 1);
    attempt2Id = d2Dash.data.pendingOffers[0].id;
  });

  await t.test('6. Driver 2 atomic accept + double-accept concurrency lock + hospital notification creation', async () => {
    // Unauthorized Driver 1 cannot accept Driver 2's offer
    const wrongDriverAccept = await api(`/api/v1/sos/offers/${attempt2Id}/accept`, 'POST', driver1Token);
    assert.equal(wrongDriverAccept.status, 403);

    // Concurrent accept attempts from Driver 2: only ONE can create trip
    const [acc1, acc2] = await Promise.all([
      api(`/api/v1/sos/offers/${attempt2Id}/accept`, 'POST', driver2Token),
      api(`/api/v1/sos/offers/${attempt2Id}/accept`, 'POST', driver2Token),
    ]);
    const freshAccepts = [acc1, acc2].filter((r) => r.status === 200 && r.data.isIdempotentReplay === false);
    assert.equal(freshAccepts.length, 1, 'Concurrent accept must create strictly 1 fresh acceptance');
    const secondOutcomeValid = [acc1, acc2].every(
      (r) => (r.status === 200 && typeof r.data.isIdempotentReplay === 'boolean') || r.status === 409
    );
    assert.equal(secondOutcomeValid, true, 'Duplicate concurrent call must either replay idempotently or return 409 conflict');

    const tripsForRequest = await prisma.emergencyTrip.findMany({ where: { requestId: activeRequestId } });
    assert.equal(tripsForRequest.length, 1, 'Strictly 1 EmergencyTrip must be created under concurrency');

    const winner = freshAccepts[0].data;
    tripId = winner.trip.id;

    // Verify Ambulance 2 marked unavailable & HospitalNotification persisted
    const amb2 = await prisma.ambulance.findUnique({ where: { id: amb2Id } });
    assert.equal(amb2?.isAvailable, false);

    const hospNotifs = await prisma.hospitalNotification.findMany({
      where: { hospitalId: hospital1Id, requestId: activeRequestId },
    });
    assert.equal(hospNotifs.length, 1);

    assert.ok(capturedSocketEvents.some((e) => e.event === 'driver_accepted' && e.payload.requestId === activeRequestId));
    assert.ok(capturedSocketEvents.some((e) => e.event === 'driver_assigned' && e.payload.requestId === activeRequestId));
    assert.ok(
      capturedSocketEvents.some((e) => e.event === 'hospital_notified' && e.room.includes(`hospital:${hospital1Id}`)),
      'hospital_notified must emit strictly to destination hospital room'
    );
  });

  await t.test('7. Patient sees active emergency status, assigned driver, and in-app notifications', async () => {
    const activeRes = await api('/api/v1/requests/active', 'GET', patientToken);
    assert.equal(activeRes.status, 200);
    assert.equal(activeRes.data.id, activeRequestId);
    assert.equal(activeRes.data.driverId, driver2Id);
    assert.equal(activeRes.data.hospitalId, hospital1Id);

    const notifsRes = await api('/api/v1/notifications', 'GET', patientToken);
    assert.equal(notifsRes.status, 200);
    const items = notifsRes.data?.data?.notifications || notifsRes.data?.notifications || [];
    assert.ok(items.length >= 1, 'Patient should have persisted dispatch notification');
  });

  await t.test('8. Driver GPS ping persists to Ambulance + LiveAmbulanceLocation, and patient reads real coordinates', async () => {
    const pingRes = await api(`/api/v1/sos/trips/${tripId}/location`, 'POST', driver2Token, {
      lat: 21.1502,
      lng: 79.0921,
      gpsAccuracy: 9.2,
      speedKmH: 42,
    });
    assert.equal(pingRes.status, 200);
    assert.equal(pingRes.data.success, true);
    assert.equal(pingRes.data.gpsAccuracy, 9.2);
    assert.ok(pingRes.data.locationRecordId);

    // Check LiveAmbulanceLocation trail row in DB
    const trailRows = await prisma.liveAmbulanceLocation.findMany({ where: { vehicleId: amb2Id } });
    assert.ok(trailRows.length >= 1);
    assert.equal(trailRows[0].latitude, 21.1502);
    assert.equal(trailRows[0].longitude, 79.0921);
    assert.equal(trailRows[0].tripId, tripId);

    assert.ok(
      capturedSocketEvents.some((e) => e.event === 'driver_location_updated' && e.payload.lat === 21.1502),
      'Should emit driver_location_updated'
    );

    // Patient fetches authorized trip location endpoint
    const trackRes = await api(`/api/v1/sos/trips/${tripId}/location`, 'GET', patientToken);
    assert.equal(trackRes.status, 200);
    assert.equal(trackRes.data.currentLat, 21.1502);
    assert.equal(trackRes.data.currentLng, 79.0921);
    assert.equal(trackRes.data.gpsAccuracy, 9.2);
    assert.ok(Array.isArray(trackRes.data.trail) && trackRes.data.trail.length >= 1);
  });

  await t.test('9. Role & tenant security boundaries block unauthorized access (401/403)', async () => {
    // Unauthenticated blocked
    const noAuth = await api(`/api/v1/sos/${activeRequestId}`, 'GET');
    assert.equal(noAuth.status, 401);

    // Another patient blocked from viewing Patient 1's SOS or tracking trip
    const otherPatSos = await api(`/api/v1/sos/${activeRequestId}`, 'GET', patient2Token);
    assert.equal(otherPatSos.status, 403);

    const otherPatLoc = await api(`/api/v1/sos/trips/${tripId}/location`, 'GET', patient2Token);
    assert.equal(otherPatLoc.status, 403);

    // Hospital 2 blocked from reading/acknowledging/handing over Hospital 1's emergency
    const hosp2Emergencies = await api('/api/v1/hospitals/emergencies', 'GET', hospital2Token);
    assert.equal(hosp2Emergencies.status, 200);
    assert.equal(
      hosp2Emergencies.data.requests.some((r: any) => r.id === activeRequestId),
      false,
      'Hospital 2 must NEVER see Hospital 1 emergencies'
    );

    const hosp2Ack = await api(`/api/v1/hospitals/requests/${activeRequestId}/acknowledge`, 'POST', hospital2Token, {});
    assert.equal(hosp2Ack.status, 403);

    const hosp2Handover = await api(`/api/v1/hospitals/requests/${activeRequestId}/handover`, 'POST', hospital2Token, {
      handoverStatus: 'HANDOVER_COMPLETE',
    });
    assert.equal(hosp2Handover.status, 403);

    // Patient blocked from hospital endpoint
    const patAck = await api(`/api/v1/hospitals/requests/${activeRequestId}/acknowledge`, 'POST', patientToken, {});
    assert.equal(patAck.status, 403);
  });

  await t.test('10. Hospital acknowledges receipt, driver picks up patient (non-cancellable), and completes ER handover', async () => {
    // Destination Hospital sees inbound emergency
    const h1Emerg = await api('/api/v1/hospitals/emergencies', 'GET', hospital1Token);
    assert.equal(h1Emerg.status, 200);
    assert.equal(h1Emerg.data.requests.some((r: any) => r.id === activeRequestId), true);
    assert.ok(h1Emerg.data.notifications.length >= 1);

    // Hospital acknowledges emergency
    const ackRes = await api(`/api/v1/hospitals/requests/${activeRequestId}/acknowledge`, 'POST', hospital1Token, {
      notes: 'Trauma bay prepared',
    });
    assert.equal(ackRes.status, 200);
    assert.ok(ackRes.data.request.hospitalAcknowledgedAt);
    assert.equal(ackRes.data.request.hospitalHandoverStatus, 'ACKNOWLEDGED');
    assert.ok(capturedSocketEvents.some((e) => e.event === 'hospital_acknowledged' && e.payload.requestId === activeRequestId));

    // Driver picks up patient -> emits patient_picked_up & disables patient cancel
    const pickupRes = await api(`/api/v1/sos/trips/${tripId}/status`, 'POST', driver2Token, {
      status: TripLifecycleStatus.PATIENT_PICKED_UP,
    });
    assert.equal(pickupRes.status, 200);
    assert.ok(capturedSocketEvents.some((e) => e.event === 'patient_picked_up' && e.payload.requestId === activeRequestId));

    // Patient cancel blocked after pickup
    const blockedCancel = await api(`/api/v1/sos/${activeRequestId}/cancel`, 'POST', patientToken, {
      reason: 'Too late',
    });
    assert.equal(blockedCancel.status, 400);
    assert.equal(blockedCancel.data.code, 'CANCELLATION_NOT_ALLOWED');

    // Driver moves IN_TRANSIT -> AT_DESTINATION
    const transitRes = await api(`/api/v1/sos/trips/${tripId}/status`, 'POST', driver2Token, {
      status: TripLifecycleStatus.IN_TRANSIT,
    });
    assert.equal(transitRes.status, 200);

    const arrivedRes = await api(`/api/v1/sos/trips/${tripId}/status`, 'POST', driver2Token, {
      status: TripLifecycleStatus.AT_DESTINATION,
    });
    assert.equal(arrivedRes.status, 200);

    // Hospital completes handover -> completes trip, marks EmergencyRequest COMPLETED, frees Ambulance 2!
    const handoverRes = await api(`/api/v1/hospitals/requests/${activeRequestId}/handover`, 'POST', hospital1Token, {
      handoverStatus: 'HANDOVER_COMPLETE',
      notes: 'Patient admitted to ER Bay 1',
      completeTrip: true,
    });
    assert.equal(handoverRes.status, 200);
    assert.equal(handoverRes.data.completed, true);
    assert.equal(handoverRes.data.request.status, RequestStatus.COMPLETED);
    assert.equal(handoverRes.data.request.hospitalHandoverStatus, 'HANDOVER_COMPLETE');
    assert.ok(capturedSocketEvents.some((e) => e.event === 'emergency_completed' && e.payload.requestId === activeRequestId));

    // Verify Ambulance 2 released back to available fleet & full EmergencyEvent audit trail persisted
    const amb2After = await prisma.ambulance.findUnique({ where: { id: amb2Id } });
    assert.equal(amb2After?.isAvailable, true, 'Ambulance must become available again after emergency completion');

    const auditEvents = await prisma.emergencyEvent.findMany({ where: { requestId: activeRequestId } });
    assert.ok(auditEvents.length >= 6, 'Should persist full audit trail across SOS, offer, accept, ack, pickup, handover');

    const finalSos = await api(`/api/v1/sos/${activeRequestId}`, 'GET', patientToken);
    assert.equal(finalSos.status, 200);
    assert.equal(finalSos.data.request.status, RequestStatus.COMPLETED);
    assert.ok(Array.isArray(finalSos.data.request.events) && finalSos.data.request.events.length >= 6);
  });
});
