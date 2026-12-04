process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { EventEmitter } from 'events';
import * as bcrypt from 'bcryptjs';
import { Server } from 'socket.io';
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

interface EmittedRoomEvent {
  room: string;
  event: string;
  data: any;
}

class MockSocket extends EventEmitter {
  id: string;
  handshake: { auth: Record<string, any>; headers: Record<string, any> };
  rooms = new Set<string>();
  user: any = null;

  constructor(id: string, token?: string) {
    super();
    this.id = id;
    this.handshake = {
      auth: token ? { token } : {},
      headers: token ? { authorization: `Bearer ${token}` } : {},
    };
    this.rooms.add(id);
  }

  join(room: string) {
    this.rooms.add(room);
  }

  leave(room: string) {
    this.rooms.delete(room);
  }
}

let server: http.Server;
let ioServer: Server;
let baseUrl: string;
const capturedRoomEmits: EmittedRoomEvent[] = [];

let patient1Id = '';
let patient1Token = '';
let patient2Id = '';
let patient2Token = '';
let driver1Id = '';
let driver1Token = '';
let driver2Id = '';
let driver2Token = '';
let hospitalAdminId = '';
let hospitalAdminToken = '';
let operatorAdminToken = '';
let superAdminToken = '';

let hospitalId = '';
let amb1Id = '';
let amb2Id = '';
let demoAmbId = '';

function recordRoomEmits(io: Server) {
  const originalTo = io.to.bind(io);
  (io as any).to = (roomOrRooms: string | string[]) => {
    const rooms = Array.isArray(roomOrRooms) ? roomOrRooms : [roomOrRooms];
    const target = originalTo(roomOrRooms);
    const origEmit = target.emit.bind(target);
    return new Proxy(target, {
      get(t, prop) {
        if (prop === 'emit') {
          return (event: string, data: any) => {
            for (const r of rooms) {
              capturedRoomEmits.push({ room: r, event, data });
            }
            return origEmit(event, data);
          };
        }
        if (prop === 'to') {
          return (nextRoom: string) => {
            const combined = [...rooms, nextRoom];
            const chain = (io as any).to(combined);
            return chain;
          };
        }
        return (t as any)[prop];
      },
    });
  };
}

async function connectSocket(id: string, token?: string): Promise<MockSocket> {
  const sock = new MockSocket(id, token);
  const rootNs: any = ioServer.of('/');
  await new Promise<void>((resolve, reject) => {
    rootNs.run(sock as any, (err?: Error) => {
      if (err) reject(err);
      else resolve();
    });
  });
  const listeners = ioServer.listeners('connection');
  await (listeners[0] as any)(sock);
  await new Promise((r) => setTimeout(r, 25));
  return sock;
}

function waitForSocketEvent(socket: MockSocket, ...events: string[]): Promise<{ event: string; data: any }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timeout waiting for socket event: ${events.join(', ')}`));
    }, 3000);

    const handlers = events.map((ev) => {
      const fn = (data: any) => {
        cleanup();
        resolve({ event: ev, data });
      };
      socket.on(ev, fn);
      return { ev, fn };
    });

    function cleanup() {
      clearTimeout(timer);
      for (const h of handlers) {
        socket.off(h.ev, h.fn);
      }
    }
  });
}

async function api(path: string, method = 'GET', token?: string, body?: any) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

test.before(async () => {
  process.env.NODE_ENV = 'test';
  inMemoryDb.clear();

  server = http.createServer(app);
  ioServer = new Server(server);
  setupSocketHandlers(ioServer);
  recordRoomEmits(ioServer);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const passwordHash = bcrypt.hashSync('E2EStrongPass!@#', 10);

  const p1 = await prisma.user.create({
    data: {
      name: 'Patient One',
      email: 'p1.e2e@lifelink.test',
      phone: '+919822100001',
      passwordHash,
      role: Role.PATIENT,
      isActive: true,
    },
  });
  patient1Id = p1.id;
  patient1Token = generateTokens({ id: p1.id, email: p1.email, role: p1.role, name: p1.name }).accessToken;

  await prisma.patientProfile.create({
    data: {
      userId: p1.id,
      bloodGroup: 'O_POSITIVE',
      allergies: 'Aspirin',
      medicalNotes: 'History of mild asthma',
      consentEmergencySharing: true,
    },
  });

  const p2 = await prisma.user.create({
    data: {
      name: 'Patient Two',
      email: 'p2.e2e@lifelink.test',
      phone: '+919822100002',
      passwordHash,
      role: Role.PATIENT,
      isActive: true,
    },
  });
  patient2Id = p2.id;
  patient2Token = generateTokens({ id: p2.id, email: p2.email, role: p2.role, name: p2.name }).accessToken;

  const hAdmin = await prisma.user.create({
    data: {
      name: 'Hospital Admin E2E',
      email: 'hosp.e2e@lifelink.test',
      phone: '+919822100003',
      passwordHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });
  hospitalAdminId = hAdmin.id;
  hospitalAdminToken = generateTokens({ id: hAdmin.id, email: hAdmin.email, role: hAdmin.role, name: hAdmin.name }).accessToken;

  const hosp = await prisma.hospital.create({
    data: {
      name: 'GMCH Nagpur E2E Hospital',
      address: 'Medical Square, Nagpur',
      city: 'Nagpur',
      state: 'Maharashtra',
      contactNumber: '+917122744400',
      lat: 21.1293,
      lng: 79.0967,
      adminUserId: hAdmin.id,
      verificationState: VerificationState.VERIFIED,
      isDemo: false,
    },
  });
  hospitalId = hosp.id;

  const opAdmin = await prisma.user.create({
    data: {
      name: 'Operator Admin E2E',
      email: 'op.e2e@lifelink.test',
      phone: '+919822100004',
      passwordHash,
      role: Role.OPERATOR_ADMIN,
      isActive: true,
    },
  });
  operatorAdminToken = generateTokens({ id: opAdmin.id, email: opAdmin.email, role: opAdmin.role, name: opAdmin.name }).accessToken;

  const sa = await prisma.user.create({
    data: {
      name: 'Super Admin E2E',
      email: 'sa.e2e@lifelink.test',
      phone: '+919822100005',
      passwordHash,
      role: Role.SUPER_ADMIN,
      isActive: true,
    },
  });
  superAdminToken = generateTokens({ id: sa.id, email: sa.email, role: sa.role, name: sa.name }).accessToken;

  // Driver 1 (closer to Sitabuldi pickup, verified)
  const d1 = await prisma.user.create({
    data: {
      name: 'Driver One',
      email: 'd1.e2e@lifelink.test',
      phone: '+919822100011',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
      hospitalId,
    },
  });
  driver1Id = d1.id;
  driver1Token = generateTokens({ id: d1.id, email: d1.email, role: d1.role, name: d1.name }).accessToken;

  const dp1 = await prisma.driverProfile.create({
    data: {
      userId: d1.id,
      licenseNumber: 'MH31-E2E-001',
      licenseExpiry: new Date(Date.now() + 365 * 86400 * 1000),
      verificationState: VerificationState.VERIFIED,
      organizationType: 'HOSPITAL',
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
      hospitalId,
      isDemo: false,
    },
  });

  const a1 = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-E2E-101',
      ambulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
      driverId: d1.id,
      hospitalId,
      isAvailable: true,
      verificationState: VerificationState.VERIFIED,
      verificationStatus: 'APPROVED',
      maintenanceStatus: 'OPERATIONAL',
      currentLat: 21.1460,
      currentLng: 79.0885,
      lastUpdated: new Date(),
      isDemo: false,
    },
  });
  amb1Id = a1.id;

  await prisma.driverVehicleAssignment.create({
    data: { driverId: dp1.id, ambulanceId: a1.id, isCurrent: true },
  });

  // Driver 2 (second eligible backup unit, slightly farther)
  const d2 = await prisma.user.create({
    data: {
      name: 'Driver Two',
      email: 'd2.e2e@lifelink.test',
      phone: '+919822100012',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
      hospitalId,
    },
  });
  driver2Id = d2.id;
  driver2Token = generateTokens({ id: d2.id, email: d2.email, role: d2.role, name: d2.name }).accessToken;

  const dp2 = await prisma.driverProfile.create({
    data: {
      userId: d2.id,
      licenseNumber: 'MH31-E2E-002',
      licenseExpiry: new Date(Date.now() + 365 * 86400 * 1000),
      verificationState: VerificationState.VERIFIED,
      organizationType: 'HOSPITAL',
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
      hospitalId,
      isDemo: false,
    },
  });

  const a2 = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-E2E-202',
      ambulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
      driverId: d2.id,
      hospitalId,
      isAvailable: true,
      verificationState: VerificationState.VERIFIED,
      verificationStatus: 'APPROVED',
      maintenanceStatus: 'OPERATIONAL',
      currentLat: 21.1550,
      currentLng: 79.0950,
      lastUpdated: new Date(),
      isDemo: false,
    },
  });
  amb2Id = a2.id;

  await prisma.driverVehicleAssignment.create({
    data: { driverId: dp2.id, ambulanceId: a2.id, isCurrent: true },
  });

  // Demo Ambulance right on top of pickup (must NEVER appear in real nearby or real dispatch)
  const demoAmb = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-DEMO-999',
      ambulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
      hospitalId,
      isAvailable: true,
      verificationState: VerificationState.VERIFIED,
      verificationStatus: 'APPROVED',
      maintenanceStatus: 'OPERATIONAL',
      currentLat: 21.1458,
      currentLng: 79.0882,
      lastUpdated: new Date(),
      isDemo: true,
    },
  });
  demoAmbId = demoAmb.id;
});

test.after(async () => {
  ioServer.close();
  server.close();
});

test('1. Authorization: only authenticated PATIENT can create SOS via REST and Socket.IO', async () => {
  // Unauthenticated REST -> 401
  const unauthRes = await api('/api/v1/sos/request', 'POST', undefined, {
    pickupLat: 21.1458,
    pickupLng: 79.0882,
  });
  assert.equal(unauthRes.status, 401);

  // Driver, Hospital Admin, Operator Admin, Super Admin -> 403
  for (const [label, tok] of [
    ['DRIVER', driver1Token],
    ['ADMIN_HOSPITAL', hospitalAdminToken],
    ['OPERATOR_ADMIN', operatorAdminToken],
    ['SUPER_ADMIN', superAdminToken],
  ] as const) {
    const res = await api('/api/v1/sos/request', 'POST', tok, {
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      role: 'PATIENT',
      patientId: patient1Id,
    });
    assert.equal(res.status, 403, `Role ${label} must be rejected with 403 on POST /sos/request`);
  }

  // Non-patient Socket triggers -> rejected with sos:error
  const driverSock = await connectSocket('e2e-drv-sos', driver1Token);
  const saSock = await connectSocket('e2e-sa-sos', superAdminToken);

  const dErrPromise = waitForSocketEvent(driverSock, 'sos:error');
  driverSock.emit('sos:trigger', { patientId: patient1Id, lat: 21.1458, lng: 79.0882, tripType: 'SOS' });
  const dErr = await dErrPromise;
  assert.match(dErr.data.message, /Only patient accounts/i);

  const saErrPromise = waitForSocketEvent(saSock, 'sos:error');
  saSock.emit('sos:trigger', { patientId: patient1Id, lat: 21.1458, lng: 79.0882, tripType: 'SOS' });
  const saErr = await saErrPromise;
  assert.match(saErr.data.message, /Only patient accounts/i);

  const existingCount = await prisma.emergencyRequest.count();
  assert.equal(existingCount, 0, 'Rejected non-patient triggers must not create any SOS rows');
});

test('2. Real mode excludes demo units & patient cancels pending OFFERED request revoking offered driver', async () => {
  // Verify GET /ambulances/nearby excludes demo unit
  const nearbyRes = await api('/api/v1/ambulances/nearby?lat=21.1458&lng=79.0882', 'GET', patient1Token);
  assert.equal(nearbyRes.status, 200);
  assert.ok(Array.isArray(nearbyRes.data));
  assert.equal(
    nearbyRes.data.some((a: any) => a.id === demoAmbId),
    false,
    'Demo vehicle must never appear in patient nearby ambulances'
  );

  capturedRoomEmits.length = 0;

  const sosRes = await api('/api/v1/sos/request', 'POST', patient1Token, {
    pickupLat: 21.1458,
    pickupLng: 79.0882,
    pickupAddress: 'Sitabuldi Square, Nagpur',
    category: 'CARDIAC',
    urgencyLevel: 'CRITICAL',
    requiredAmbulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
    isDemo: false,
  });
  assert.equal(sosRes.status, 201);
  const reqId = sosRes.data.request.id;
  assert.equal(sosRes.data.request.status, RequestStatus.OFFERED);
  assert.equal(sosRes.data.request.isDemo, false);

  // Check Driver 1 dashboard has offer, and patient clinical profile & phone are NOT leaked before acceptance
  const d1Dash = await api('/api/v1/sos/driver/dashboard', 'GET', driver1Token);
  assert.equal(d1Dash.status, 200);
  assert.equal(d1Dash.data.pendingOffers.length, 1);
  const offer = d1Dash.data.pendingOffers[0];
  assert.equal(offer.requestId, reqId);
  assert.equal(offer.request?.patient?.phone, undefined);
  assert.equal(offer.request?.patient?.patientProfile, undefined);

  // Patient cancels before acceptance -> Driver 1 receives dispatch:revoked / emergency:cancelled
  const cancelRes = await api('/api/v1/requests/cancel', 'POST', patient1Token, { reason: 'Found nearby doctor' });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.request.status, RequestStatus.CANCELLED);

  const driverRevokedEmit = capturedRoomEmits.find(
    (e) => e.room === `driver:${driver1Id}` && (e.event === 'dispatch:revoked' || e.event === 'emergency:cancelled')
  );
  assert.ok(driverRevokedEmit, 'Offered driver must be notified immediately when patient cancels pending request');
});

test('3. End-to-End Flow: SOS -> Decline escalation -> Atomic Accept -> Permitted GPS -> Status Progression -> History', async () => {
  capturedRoomEmits.length = 0;
  const pat1Sock = await connectSocket('e2e-p1', patient1Token);
  const pat2Sock = await connectSocket('e2e-p2', patient2Token);
  assert.ok(pat1Sock.rooms.has(`patient:${patient1Id}`));
  assert.ok(pat2Sock.rooms.has(`patient:${patient2Id}`));

  // Mark Driver 2's ambulance lastUpdated stale/unset (epoch 0) before acceptance so we verify NO fake GPS is shown initially
  await prisma.ambulance.update({
    where: { id: amb2Id },
    data: { lastUpdated: new Date(0) },
  });
  // Keep Driver 1 fresh so Driver 1 gets first offer, then declines
  await prisma.ambulance.update({
    where: { id: amb1Id },
    data: { lastUpdated: new Date() },
  });

  // Step A: Patient submits real SOS
  const sosRes = await api('/api/v1/sos/request', 'POST', patient1Token, {
    pickupLat: 21.1458,
    pickupLng: 79.0882,
    pickupAddress: 'Dharampeth, Nagpur',
    category: 'CARDIAC',
    urgencyLevel: 'CRITICAL',
    requiredAmbulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
    hospitalId,
    isDemo: false,
  });
  assert.equal(sosRes.status, 201);
  const requestId = sosRes.data.request.id;

  const attempt1 = await prisma.dispatchAttempt.findFirst({
    where: { requestId, status: DispatchAttemptStatus.OFFERED },
  });
  assert.ok(attempt1);
  assert.equal(attempt1.driverId, driver1Id);

  // Step B: Authorization checks before accept
  const patientAcceptRes = await api(`/api/v1/sos/offers/${attempt1.id}/accept`, 'POST', patient1Token);
  assert.equal(patientAcceptRes.status, 403);
  const wrongDriverAcceptRes = await api(`/api/v1/sos/offers/${attempt1.id}/accept`, 'POST', driver2Token);
  assert.equal(wrongDriverAcceptRes.status, 403);
  const wrongDriverRejectRes = await api(`/api/v1/sos/offers/${attempt1.id}/reject`, 'POST', driver2Token, { reason: 'Spoof' });
  assert.equal(wrongDriverRejectRes.status, 403);

  // Restore Driver 2's fresh location ping right as Driver 1 declines so Driver 2 is eligible for escalation
  await prisma.ambulance.update({
    where: { id: amb2Id },
    data: { lastUpdated: new Date(0) }, // Test first with stale? Wait: evaluateCandidateEligibility requires <30m to be eligible!
  });
  // Wait: simulate Driver 2 sending permitted GPS right before Driver 1 rejects (real GPS ping via PUT /ambulances/location)
  const d2LocPingBefore = await api('/api/v1/ambulances/location', 'PUT', driver2Token, {
    lat: 21.155,
    lng: 79.095,
  });
  assert.equal(d2LocPingBefore.status, 200);

  // Step C: Driver 1 declines -> escalates to Driver 2
  const rejectRes = await api(`/api/v1/sos/offers/${attempt1.id}/reject`, 'POST', driver1Token, { reason: 'Traffic blocked' });
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.data.escalation.nextOffered, true);

  const attempt2 = await prisma.dispatchAttempt.findFirst({
    where: { requestId, status: DispatchAttemptStatus.OFFERED },
  });
  assert.ok(attempt2);
  assert.equal(attempt2.driverId, driver2Id);

  // Verify old Driver 1 offer cannot be accepted after declining
  const staleAcceptRes = await api(`/api/v1/sos/offers/${attempt1.id}/accept`, 'POST', driver1Token);
  assert.equal(staleAcceptRes.status, 400);

  // Now simulate amb2 lastUpdated > 30m right at accept? No, dispatchEngine recheck excludes >30m!
  // Instead test simultaneous acceptance race on attempt2 by Driver 2 (double accept -> 1 created + 1 conflict/idempotent)
  capturedRoomEmits.length = 0;
  const [raceA, raceB] = await Promise.all([
    api(`/api/v1/sos/offers/${attempt2.id}/accept`, 'POST', driver2Token),
    api(`/api/v1/sos/offers/${attempt2.id}/accept`, 'POST', driver2Token),
  ]);

  const createdTrips = await prisma.emergencyTrip.findMany({ where: { driverId: driver2Id } });
  const activeTripsForReq = createdTrips.filter((t: any) => t.requestId === requestId);
  assert.equal(activeTripsForReq.length, 1, 'Simultaneous accept attempts must create at most 1 EmergencyTrip');
  assert.ok(raceA.status === 200 || raceB.status === 200);
  const winningAccept = raceA.data?.trip ? raceA : raceB;
  const tripId = winningAccept.data.trip.id;

  // Step D: Patient receives dispatch:accepted & request:accepted with confirmed driver & no passwordHash
  const patAcceptedEmit = capturedRoomEmits.find(
    (e) => e.room === `patient:${patient1Id}` && (e.event === 'request:accepted' || e.event === 'dispatch:accepted')
  );
  assert.ok(patAcceptedEmit, 'Patient room must receive acceptance event');
  assert.equal(patAcceptedEmit.data.driverId, driver2Id);
  assert.equal(patAcceptedEmit.data.driverName, 'Driver Two');
  assert.equal(patAcceptedEmit.data.vehicleNumber, 'MH-31-E2E-202');
  assert.equal(patAcceptedEmit.data.request?.driver?.passwordHash, undefined, 'Must never expose driver passwordHash');
  assert.equal(
    capturedRoomEmits.some((e) => e.room === `patient:${patient2Id}`),
    false,
    'Unrelated Patient Two must never receive Patient One acceptance or driver info'
  );

  // Patient GET /requests/active reflects confirmed driver
  const patActive = await api('/api/v1/requests/active', 'GET', patient1Token);
  assert.equal(patActive.status, 200);
  assert.equal(patActive.data.status, RequestStatus.ACCEPTED);
  assert.equal(patActive.data.driver?.name, 'Driver Two');
  assert.equal(patActive.data.ambulance?.vehicleNumber, 'MH-31-E2E-202');
  assert.equal(patActive.data.driver?.passwordHash, undefined);

  // Driver GET /requests/active gets consented clinical profile (Patient 1 consented)
  const drvActive = await api('/api/v1/requests/active', 'GET', driver2Token);
  assert.equal(drvActive.status, 200);
  assert.equal(drvActive.data.patient?.patientProfile?.bloodGroup, 'O_POSITIVE');

  // Step E: Driver permitted GPS updates + authorization checks
  const unauthLoc = await api(`/api/v1/sos/trips/${tripId}/location`, 'POST', driver1Token, { lat: 21.15, lng: 79.09 });
  assert.equal(unauthLoc.status, 403, 'Unassigned Driver 1 cannot push location to Driver 2 trip');
  const patPushLoc = await api(`/api/v1/sos/trips/${tripId}/location`, 'POST', patient1Token, { lat: 21.15, lng: 79.09 });
  assert.equal(patPushLoc.status, 403, 'Patient cannot push driver location');
  const badLoc = await api(`/api/v1/sos/trips/${tripId}/location`, 'POST', driver2Token, { lat: 120, lng: 79.09 });
  assert.equal(badLoc.status, 400, 'Invalid coordinates must be rejected');

  capturedRoomEmits.length = 0;
  const goodLoc = await api(`/api/v1/sos/trips/${tripId}/location`, 'POST', driver2Token, {
    lat: 21.1499,
    lng: 79.0911,
    gpsAccuracy: 12,
    speedKmH: 38,
  });
  assert.equal(goodLoc.status, 200);
  assert.equal(goodLoc.data.isDemo, false);

  const patLocEmit = capturedRoomEmits.find(
    (e) => e.room === `patient:${patient1Id}` && (e.event === 'ambulance:location' || e.event === 'driver_location_updated')
  );
  assert.ok(patLocEmit, 'Assigned patient must receive driver live location');
  assert.equal(patLocEmit.data.lat, 21.1499);
  assert.equal(patLocEmit.data.lng, 79.0911);
  assert.equal(
    capturedRoomEmits.some((e) => e.room === `patient:${patient2Id}`),
    false,
    'Unauthorized Patient Two must never receive driver location'
  );

  // Unauthorized patient cannot query GET /trips/:tripId/location
  const p2LocRead = await api(`/api/v1/sos/trips/${tripId}/location`, 'GET', patient2Token);
  assert.equal(p2LocRead.status, 403);
  const p1LocRead = await api(`/api/v1/sos/trips/${tripId}/location`, 'GET', patient1Token);
  assert.equal(p1LocRead.status, 200);
  assert.equal(p1LocRead.data.currentLat, 21.1499);
  assert.equal(p1LocRead.data.dataFreshness, 'LIVE');

  // Socket driver:location_update cannot spoof another driverId
  const d1Sock = await connectSocket('e2e-d1-spoof', driver1Token);
  d1Sock.emit('driver:location_update', { driverId: driver2Id, requestId, lat: 21.999, lng: 79.999 });
  await new Promise((r) => setTimeout(r, 40));
  const amb2Check = await prisma.ambulance.findUnique({ where: { id: amb2Id } });
  assert.equal(amb2Check?.currentLat, 21.1499, 'Driver 1 spoofing Driver 2 ID on socket must never overwrite Driver 2 location');

  // Step F: Status Progression + Patient Realtime Notifications + Post-Pickup Cancellation Guard
  const unauthStatus = await api(`/api/v1/sos/trips/${tripId}/status`, 'POST', driver1Token, { status: TripLifecycleStatus.AMBULANCE_ARRIVING });
  assert.equal(unauthStatus.status, 403);

  for (const nextStatus of [
    TripLifecycleStatus.AMBULANCE_ARRIVING,
    TripLifecycleStatus.PATIENT_PICKED_UP,
    TripLifecycleStatus.IN_TRANSIT,
    TripLifecycleStatus.AT_DESTINATION,
  ]) {
    capturedRoomEmits.length = 0;
    const stRes = await api(`/api/v1/sos/trips/${tripId}/status`, 'POST', driver2Token, { status: nextStatus });
    assert.equal(stRes.status, 200);
    assert.equal(stRes.data.trip.status, nextStatus);
    assert.equal(stRes.data.request.status, nextStatus);
    assert.equal(stRes.data.request.driver?.name, 'Driver Two');

    const statusEmit = capturedRoomEmits.find(
      (e) => e.room === `patient:${patient1Id}` && e.event === 'trip:status_changed'
    );
    assert.ok(statusEmit, `Patient must receive trip:status_changed for ${nextStatus}`);
    assert.equal(statusEmit.data.status, nextStatus);
    assert.equal(statusEmit.data.request?.status, nextStatus);
    assert.equal(statusEmit.data.request?.driver?.name, 'Driver Two');

    if (nextStatus === TripLifecycleStatus.PATIENT_PICKED_UP) {
      const cancelBlocked = await api('/api/v1/requests/cancel', 'POST', patient1Token, { reason: 'Cancel after pickup' });
      assert.equal(cancelBlocked.status, 400);
      assert.equal(cancelBlocked.data.code, 'CANCELLATION_NOT_ALLOWED');
    }
  }

  // Complete handover -> frees ambulance, moves out of active into history
  capturedRoomEmits.length = 0;
  const completeRes = await api(`/api/v1/sos/trips/${tripId}/status`, 'POST', driver2Token, {
    status: TripLifecycleStatus.COMPLETED,
  });
  assert.equal(completeRes.status, 200);
  assert.equal(completeRes.data.request.status, RequestStatus.COMPLETED);

  const amb2AfterComplete = await prisma.ambulance.findUnique({ where: { id: amb2Id } });
  assert.equal(amb2AfterComplete?.isAvailable, true, 'Completed trip must mark ambulance available again');

  const patActiveAfter = await api('/api/v1/requests/active', 'GET', patient1Token);
  assert.equal(patActiveAfter.status, 200);
  assert.equal(patActiveAfter.data, null);

  const patHistory = await api('/api/v1/requests/history', 'GET', patient1Token);
  assert.equal(patHistory.status, 200);
  assert.ok(patHistory.data.some((r: any) => r.id === requestId && r.status === RequestStatus.COMPLETED));
});

test('4. Recovery & Unconsented Privacy: No eligible ambulance returns 112 fallback; false consent hides clinical notes', async () => {
  // Set Patient Two consentEmergencySharing = false and Driver 2 unavailable so zero ambulances available first
  await prisma.patientProfile.create({
    data: {
      userId: patient2Id,
      bloodGroup: 'A_NEGATIVE',
      allergies: 'Sulfa',
      consentEmergencySharing: false,
    },
  });
  await prisma.ambulance.update({ where: { id: amb1Id }, data: { isAvailable: false } });
  await prisma.ambulance.update({ where: { id: amb2Id }, data: { isAvailable: false } });

  // SOS returns NO_ELIGIBLE_AMBULANCE + official 112 notice
  const noAmbRes = await api('/api/v1/sos/request', 'POST', patient2Token, {
    pickupLat: 21.1458,
    pickupLng: 79.0882,
    category: 'GENERAL',
    isDemo: false,
  });
  assert.equal(noAmbRes.status, 200);
  assert.equal(noAmbRes.data.code, 'NO_ELIGIBLE_AMBULANCE');
  assert.equal(noAmbRes.data.officialEmergencyFallback?.nationalEmergencyNumber, '112');

  // Re-enable Driver 1, submit SOS for unconsented Patient 2, accept, check clinical profile is hidden
  await prisma.ambulance.update({
    where: { id: amb1Id },
    data: { isAvailable: true, lastUpdated: new Date() },
  });
  const sos2 = await api('/api/v1/sos/request', 'POST', patient2Token, {
    pickupLat: 21.1458,
    pickupLng: 79.0882,
    category: 'GENERAL',
    isDemo: false,
  });
  assert.equal(sos2.status, 201);
  const req2Id = sos2.data.request.id;

  const att2 = await prisma.dispatchAttempt.findFirst({
    where: { requestId: req2Id, status: DispatchAttemptStatus.OFFERED },
  });
  assert.ok(att2);

  const acc2 = await api(`/api/v1/sos/offers/${att2.id}/accept`, 'POST', driver1Token);
  assert.equal(acc2.status, 200);

  const drvActive2 = await api('/api/v1/requests/active', 'GET', driver1Token);
  assert.equal(drvActive2.status, 200);
  assert.equal(drvActive2.data.patient?.patientProfile, null, 'Unconsented clinical profile must stay hidden');

  // Clean up completed trip
  await api(`/api/v1/sos/trips/${acc2.data.trip.id}/status`, 'POST', driver1Token, {
    status: TripLifecycleStatus.COMPLETED,
  });
});

test('5. Demo dispatch quarantine & non-simulated driver GPS: demo SOS matches only demo driver, real drivers excluded, live GPS flagged isSimulated=false', async () => {
  const bcrypt = await import('bcryptjs');
  const passwordHash = bcrypt.hashSync('Password@123', 10);

  const demoHospAdmin = await prisma.user.create({
    data: {
      name: '[DEMO] Test Hospital Admin',
      email: 'demo.hosp.admin.e2e@lifelink.test',
      phone: '+919800000998',
      passwordHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });

  const demoHosp = await prisma.hospital.create({
    data: {
      name: '[DEMO] Test Training Hospital',
      address: 'Demo Campus, Nagpur',
      city: 'Nagpur',
      state: 'Maharashtra',
      lat: 21.1485,
      lng: 79.0905,
      contactNumber: '+917120000000',
      adminUserId: demoHospAdmin.id,
      verificationState: VerificationState.VERIFIED,
      isDemo: true,
    },
  });

  const demoDrv = await prisma.user.create({
    data: {
      name: 'Demo Sandbox Driver',
      email: 'demo.drv.e2e@lifelink.test',
      phone: '+919800000999',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
      hospitalId: demoHosp.id,
    },
  });
  const demoDrvToken = generateTokens({ id: demoDrv.id, email: demoDrv.email, role: demoDrv.role, name: demoDrv.name }).accessToken;

  const demoDp = await prisma.driverProfile.create({
    data: {
      userId: demoDrv.id,
      licenseNumber: 'DEMO-E2E-999',
      licenseExpiry: new Date(Date.now() + 365 * 86400 * 1000),
      verificationState: VerificationState.VERIFIED,
      organizationType: 'HOSPITAL',
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
      hospitalId: demoHosp.id,
      isDemo: true,
    },
  });

  await prisma.ambulance.update({
    where: { id: demoAmbId },
    data: {
      driverId: demoDrv.id,
      hospitalId: demoHosp.id,
      isAvailable: true,
      lastUpdated: new Date(),
    },
  });
  await prisma.driverVehicleAssignment.create({
    data: { driverId: demoDp.id, ambulanceId: demoAmbId, isCurrent: true },
  });

  const patSock = await connectSocket('e2e-demo-pat', patient1Token);
  const demoDrvSock = await connectSocket('e2e-demo-drv', demoDrvToken);
  assert.ok(patSock.rooms.has(`patient:${patient1Id}`));
  assert.ok(demoDrvSock.rooms.has(`driver:${demoDrv.id}`));

  capturedRoomEmits.length = 0;

  const demoSos = await api('/api/v1/sos/request', 'POST', patient1Token, {
    pickupLat: 21.1458,
    pickupLng: 79.0882,
    tripType: 'SOS',
    category: 'CARDIAC',
    requiredAmbulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
    isDemo: true,
    idempotencyKey: `e2e-demo-${Date.now()}`,
  });
  assert.equal(demoSos.status, 201);
  const demoReqId = demoSos.data.request.id;

  const offerEvt = capturedRoomEmits.find(
    (e) => e.room === `driver:${demoDrv.id}` && e.event === 'dispatch:offer' && e.data?.requestId === demoReqId
  );
  assert.ok(offerEvt, 'Demo driver room must receive dispatch:offer');
  assert.equal(offerEvt.data.isDemo, true);

  // Confirm real non-demo drivers did NOT receive a demo offer
  const offeredReal = await prisma.dispatchAttempt.findFirst({
    where: { requestId: demoReqId, driverId: driver1Id },
  });
  assert.equal(offeredReal, null, 'Real driver 1 must never be offered a demo SOS request');

  const demoAttempt = await prisma.dispatchAttempt.findFirst({
    where: { requestId: demoReqId, driverId: demoDrv.id, status: DispatchAttemptStatus.OFFERED },
  });
  assert.ok(demoAttempt);

  // Real driver attempts to accept demo offer -> rejected
  const forbiddenRealAccept = await api(`/api/v1/sos/offers/${demoAttempt.id}/accept`, 'POST', driver1Token);
  assert.equal(forbiddenRealAccept.status, 403);

  // Demo driver accepts demo offer
  capturedRoomEmits.length = 0;
  const demoAccept = await api(`/api/v1/sos/offers/${demoAttempt.id}/accept`, 'POST', demoDrvToken);
  assert.equal(demoAccept.status, 200);
  const acceptEvt = capturedRoomEmits.find(
    (e) => e.room === `patient:${patient1Id}` && (e.event === 'request:accepted' || e.event === 'dispatch:accepted')
  );
  assert.ok(acceptEvt, 'Patient room must receive demo acceptance event');
  assert.equal(acceptEvt.data.request.driverId, demoDrv.id);
  assert.equal(acceptEvt.data.request.ambulance.vehicleNumber, 'MH-31-DEMO-999');
  assert.equal(acceptEvt.data.lat, null, 'Demo acceptance must await real driver GPS instead of fabricating coords');

  // Demo driver recovers active trip via /requests/active without ?includeDemo=true
  const demoDrvActive = await api('/api/v1/requests/active', 'GET', demoDrvToken);
  assert.equal(demoDrvActive.status, 200);
  assert.equal(demoDrvActive.data.id, demoReqId);

  // Demo driver sends genuine browser GPS -> broadcasted with isSimulated=false
  capturedRoomEmits.length = 0;
  const gpsPush = await api(`/api/v1/sos/trips/${demoAccept.data.trip.id}/location`, 'POST', demoDrvToken, {
    lat: 21.1471,
    lng: 79.0894,
    gpsAccuracy: 12,
  });
  assert.equal(gpsPush.status, 200);
  const locEvt = capturedRoomEmits.find(
    (e) => e.room === `patient:${patient1Id}` && e.event === 'ambulance:location'
  );
  assert.ok(locEvt, 'Patient room must receive demo driver genuine location update');
  assert.equal(locEvt.data.lat, 21.1471);
  assert.equal(locEvt.data.lng, 79.0894);
  assert.equal(locEvt.data.isSimulated, false, 'Real driver GPS must never be flagged simulated');

  await api(`/api/v1/sos/trips/${demoAccept.data.trip.id}/status`, 'POST', demoDrvToken, {
    status: TripLifecycleStatus.COMPLETED,
  });
});
