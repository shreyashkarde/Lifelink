process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { EventEmitter } from 'events';
import { Server } from 'socket.io';
import * as bcrypt from 'bcryptjs';
import {
  Role,
  VerificationState,
  AmbulanceType,
  RequestStatus,
  DispatchAttemptStatus,
} from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { setupSocketHandlers } from '../src/socket';
import { generateTokens } from '../src/services/tokenService';
import { dispatchOfferToCandidate } from '../src/services/dispatchEngine';

interface EmittedRoomEvent {
  room: string;
  event: string;
  payload: any;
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
      headers: {},
    };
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
const capturedGlobalEmits: Array<{ event: string; payload: any }> = [];

let patientId: string;
let patientToken: string;

let hospitalId: string;
let hospitalAdminId: string;
let hospitalAdminToken: string;

let otherHospitalId: string;
let otherHospitalAdminId: string;
let otherHospitalAdminToken: string;

let superAdminId: string;
let superAdminToken: string;

let operatorAdminId: string;
let operatorAdminToken: string;
let operatorId: string;

let driver1Id: string;
let driver1Token: string;
let driver1ProfileId: string;
let amb1Id: string;

let driver2Id: string;
let driver2Token: string;
let driver2ProfileId: string;
let amb2Id: string;

let uninvolvedDriverId: string;
let uninvolvedDriverToken: string;
let uninvolvedAmbId: string;

/**
 * Connects a MockSocket through Socket.IO's real `io.use(...)` middleware stack
 * and then triggers the registered `connection` handler.
 */
async function connectSocketWithHandshake(id: string, token?: string): Promise<MockSocket> {
  const sock = new MockSocket(id, token);
  const nsp = ioServer.of('/') as any;

  await new Promise<void>((resolve, reject) => {
    nsp.run(sock, (err?: Error) => {
      if (err) reject(err);
      else resolve();
    });
  });

  const connectionListeners = ioServer.listeners('connection');
  assert.ok(connectionListeners.length > 0, 'Socket.IO connection listener must be registered');
  await (connectionListeners[0] as any)(sock);
  return sock;
}

function waitForSocketEvent<T = any>(
  sock: EventEmitter,
  successEvent: string,
  errorEvent?: string,
  timeoutMs = 2000
): Promise<{ event: string; data: T }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timeout waiting for socket event (${successEvent}${errorEvent ? ` / ${errorEvent}` : ''})`));
    }, timeoutMs);

    const onSuccess = (data: T) => {
      cleanup();
      resolve({ event: successEvent, data });
    };

    const onError = (data: T) => {
      cleanup();
      resolve({ event: errorEvent!, data });
    };

    const cleanup = () => {
      clearTimeout(timer);
      sock.off(successEvent, onSuccess);
      if (errorEvent) sock.off(errorEvent, onError);
    };

    sock.on(successEvent, onSuccess);
    if (errorEvent) sock.on(errorEvent, onError);
  });
}

async function waitForCapturedRoomEvent(
  eventName: string,
  predicate?: (entry: EmittedRoomEvent) => boolean,
  timeoutMs = 2000
): Promise<EmittedRoomEvent> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const match = capturedRoomEmits.find(
      (e) => e.event === eventName && (!predicate || predicate(e))
    );
    if (match) return match;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`Timeout waiting for room broadcast event "${eventName}"`);
}

test.before(async () => {
  process.env.NODE_ENV = 'test';
  inMemoryDb.clear();

  server = http.createServer(app);
  ioServer = new Server(server, { cors: { origin: '*' } });
  setupSocketHandlers(ioServer);

  // Spy on room-scoped emits and global io.emit without breaking room broadcasts
  const origTo = ioServer.to.bind(ioServer);
  (ioServer as any).to = (room: string | string[]) => {
    const target = origTo(room);
    const roomLabel = Array.isArray(room) ? room.join(',') : room;
    const origEmit = target.emit.bind(target);
    target.emit = ((event: string, payload?: any) => {
      capturedRoomEmits.push({ room: roomLabel, event, payload });
      return origEmit(event, payload);
    }) as any;
    return target;
  };

  const origGlobalEmit = ioServer.emit.bind(ioServer);
  (ioServer as any).emit = ((event: string, payload?: any) => {
    capturedGlobalEmits.push({ event, payload });
    return origGlobalEmit(event, payload);
  }) as any;

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const passwordHash = bcrypt.hashSync('SocketSecurityTest#2026', 10);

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

  // Patient
  const pat = await prisma.user.create({
    data: {
      name: 'Meera Kulkarni',
      email: 'meera.socket.test@lifelink.in',
      phone: '+919822110001',
      passwordHash,
      role: Role.PATIENT,
      isActive: true,
      isSuspended: false,
    },
  });
  patientId = pat.id;
  patientToken = generateTokens({ id: pat.id, email: pat.email, role: pat.role, name: pat.name }).accessToken;

  await prisma.patientProfile.create({
    data: {
      userId: pat.id,
      bloodGroup: 'O+',
      allergies: 'Sulfa drugs',
      medicalNotes: 'History of mild arrhythmia',
      consentEmergencySharing: true,
    },
  });

  // Target Hospital 1
  const h1Admin = await prisma.user.create({
    data: {
      name: 'Dr. Ashok Verma',
      email: 'hosp1.socket.test@lifelink.in',
      phone: '+919822110002',
      passwordHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });
  hospitalAdminId = h1Admin.id;
  const h1 = await prisma.hospital.create({
    data: {
      name: 'GMCH Trauma Center Nagpur',
      address: 'Medical Square, Nagpur',
      contactNumber: '+917122744400',
      city: 'Nagpur',
      state: 'Maharashtra',
      lat: 21.146,
      lng: 79.0885,
      adminUserId: h1Admin.id,
      availableBeds: 20,
      totalBeds: 50,
      verificationState: VerificationState.VERIFIED,
      isDemo: false,
    },
  });
  hospitalId = h1.id;
  hospitalAdminToken = generateTokens({
    id: h1Admin.id,
    email: h1Admin.email,
    role: h1Admin.role,
    name: h1Admin.name,
    hospitalId: h1.id,
  }).accessToken;

  // Unrelated Hospital 2 (must NOT receive Hospital 1 emergencies)
  const h2Admin = await prisma.user.create({
    data: {
      name: 'Dr. Priya Nair',
      email: 'hosp2.socket.test@lifelink.in',
      phone: '+919822110003',
      passwordHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });
  otherHospitalAdminId = h2Admin.id;
  const h2 = await prisma.hospital.create({
    data: {
      name: 'Unrelated Care Hospital',
      address: 'Hingna Road, Nagpur',
      contactNumber: '+917122744500',
      city: 'Nagpur',
      state: 'Maharashtra',
      lat: 21.11,
      lng: 79.01,
      adminUserId: h2Admin.id,
      availableBeds: 10,
      totalBeds: 30,
      verificationState: VerificationState.VERIFIED,
      isDemo: false,
    },
  });
  otherHospitalId = h2.id;
  otherHospitalAdminToken = generateTokens({
    id: h2Admin.id,
    email: h2Admin.email,
    role: h2Admin.role,
    name: h2Admin.name,
    hospitalId: h2.id,
  }).accessToken;

  // Super Admin
  const sa = await prisma.user.create({
    data: {
      name: 'Platform Super Admin',
      email: 'superadmin.socket.test@lifelink.in',
      phone: '+919822110004',
      passwordHash,
      role: Role.SUPER_ADMIN,
      isActive: true,
    },
  });
  superAdminId = sa.id;
  superAdminToken = generateTokens({ id: sa.id, email: sa.email, role: sa.role, name: sa.name }).accessToken;

  // Operator Admin
  const oa = await prisma.user.create({
    data: {
      name: 'Private Fleet Admin',
      email: 'operator.socket.test@lifelink.in',
      phone: '+919822110005',
      passwordHash,
      role: Role.OPERATOR_ADMIN,
      isActive: true,
    },
  });
  operatorAdminId = oa.id;
  const op = await prisma.ambulanceOperator.create({
    data: {
      name: 'Nagpur Rapid Response Fleet',
      tradeLicense: 'MH31-OP-9901',
      contactPhone: '+917122555000',
      email: 'fleet@lifelink.in',
      city: 'Nagpur',
      state: 'Maharashtra',
      address: 'Dharampeth, Nagpur',
      adminUserId: oa.id,
      verificationState: VerificationState.VERIFIED,
      isDemo: false,
    },
  });
  operatorId = op.id;
  operatorAdminToken = generateTokens({
    id: oa.id,
    email: oa.email,
    role: oa.role,
    name: oa.name,
    operatorId: op.id,
  }).accessToken;

  // Driver 1 (Closest to 21.1458, 79.0882)
  const d1 = await prisma.user.create({
    data: {
      name: 'Suresh Jadhav',
      email: 'driver1.socket.test@lifelink.in',
      phone: '+919822110011',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
      isSuspended: false,
      hospitalId: h1.id,
    },
  });
  driver1Id = d1.id;
  driver1Token = generateTokens({ id: d1.id, email: d1.email, role: d1.role, name: d1.name, hospitalId: h1.id }).accessToken;

  const dp1 = await prisma.driverProfile.create({
    data: {
      userId: d1.id,
      licenseNumber: 'MH31-DL-1001',
      licenseExpiry: new Date(Date.now() + 365 * 86400 * 1000),
      verificationState: VerificationState.VERIFIED,
      organizationType: 'HOSPITAL',
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
      hospitalId: h1.id,
      isDemo: false,
    },
  });
  driver1ProfileId = dp1.id;

  const a1 = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-SK-1001',
      ambulanceType: AmbulanceType.BASIC_LIFE_SUPPORT,
      driverId: d1.id,
      hospitalId: h1.id,
      isAvailable: true,
      verificationState: VerificationState.VERIFIED,
      maintenanceStatus: 'OPERATIONAL',
      currentLat: 21.1459,
      currentLng: 79.0883,
      lastUpdated: new Date(),
      isDemo: false,
    },
  });
  amb1Id = a1.id;
  await prisma.driverVehicleAssignment.create({
    data: { driverId: dp1.id, ambulanceId: a1.id, isCurrent: true },
  });

  // Driver 2 (Second closest candidate)
  const d2 = await prisma.user.create({
    data: {
      name: 'Ramesh Bhosale',
      email: 'driver2.socket.test@lifelink.in',
      phone: '+919822110012',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
      isSuspended: false,
      operatorId: op.id,
    },
  });
  driver2Id = d2.id;
  driver2Token = generateTokens({ id: d2.id, email: d2.email, role: d2.role, name: d2.name, operatorId: op.id }).accessToken;

  const dp2 = await prisma.driverProfile.create({
    data: {
      userId: d2.id,
      licenseNumber: 'MH31-DL-1002',
      licenseExpiry: new Date(Date.now() + 365 * 86400 * 1000),
      verificationState: VerificationState.VERIFIED,
      organizationType: 'PRIVATE_OPERATOR',
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
      operatorId: op.id,
      isDemo: false,
    },
  });
  driver2ProfileId = dp2.id;

  const a2 = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-SK-1002',
      ambulanceType: AmbulanceType.BASIC_LIFE_SUPPORT,
      driverId: d2.id,
      operatorId: op.id,
      isAvailable: true,
      verificationState: VerificationState.VERIFIED,
      maintenanceStatus: 'OPERATIONAL',
      currentLat: 21.152,
      currentLng: 79.095,
      lastUpdated: new Date(),
      isDemo: false,
    },
  });
  amb2Id = a2.id;
  await prisma.driverVehicleAssignment.create({
    data: { driverId: dp2.id, ambulanceId: a2.id, isCurrent: true },
  });

  // Uninvolved Driver 3 (ALS / Unavailable for BLS match or outside pool)
  const d3 = await prisma.user.create({
    data: {
      name: 'Uninvolved Driver',
      email: 'driver3.socket.test@lifelink.in',
      phone: '+919822110013',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
      isSuspended: false,
      hospitalId: h2.id,
    },
  });
  uninvolvedDriverId = d3.id;
  uninvolvedDriverToken = generateTokens({ id: d3.id, email: d3.email, role: d3.role, name: d3.name, hospitalId: h2.id }).accessToken;

  const dp3 = await prisma.driverProfile.create({
    data: {
      userId: d3.id,
      licenseNumber: 'MH31-DL-1003',
      licenseExpiry: new Date(Date.now() + 365 * 86400 * 1000),
      verificationState: VerificationState.VERIFIED,
      organizationType: 'HOSPITAL',
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
      hospitalId: h2.id,
      isDemo: false,
    },
  });

  const a3 = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-SK-1003',
      ambulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
      driverId: d3.id,
      hospitalId: h2.id,
      isAvailable: true,
      verificationState: VerificationState.VERIFIED,
      maintenanceStatus: 'OPERATIONAL',
      currentLat: 21.18,
      currentLng: 79.12,
      lastUpdated: new Date(),
      isDemo: false,
    },
  });
  uninvolvedAmbId = a3.id;
  await prisma.driverVehicleAssignment.create({
    data: { driverId: dp3.id, ambulanceId: a3.id, isCurrent: true },
  });
});

test.after(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
});

let legacyDemoReqId: string;

test('1. Middleware & unauthenticated socket cannot trigger, accept, reject, or mutate emergency state', async () => {
  capturedRoomEmits.length = 0;
  capturedGlobalEmits.length = 0;

  // Anonymous socket & forged-token socket pass through io.use cleanly with null/undefined user
  const anonSocket = await connectSocketWithHandshake('sock-anon-01');
  assert.equal(anonSocket.user, null, 'Anonymous handshake must not set socket.user');

  const forgedSocket = await connectSocketWithHandshake('sock-forged-01', 'forged.invalid.jwt');
  assert.equal(forgedSocket.user, null, 'Forged token handshake must not authenticate user');

  // Seed an existing PENDING request via REST patient or DB
  const seededReq = await prisma.emergencyRequest.create({
    data: {
      patientId,
      hospitalId,
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      status: RequestStatus.PENDING,
      tripType: 'SOS',
      requiredAmbulanceType: AmbulanceType.BASIC_LIFE_SUPPORT,
      isDemo: true,
    },
  });

  // Unauthenticated socket tries sos:trigger
  const sosErrPromise = waitForSocketEvent(anonSocket, 'sos:error');
  anonSocket.emit('sos:trigger', {
    patientId,
    lat: 21.1458,
    lng: 79.0882,
    tripType: 'SOS',
    isDemo: true,
  });
  const sosErr = await sosErrPromise;
  assert.match(sosErr.data.message, /Unauthorized|Authentication/i);

  // Unauthenticated socket tries request:accept spoofing driver1Id
  const acceptErrPromise = waitForSocketEvent(anonSocket, 'request:accept_error');
  anonSocket.emit('request:accept', { requestId: seededReq.id, driverId: driver1Id });
  const acceptErr = await acceptErrPromise;
  assert.equal(acceptErr.data.code, 'UNAUTHORIZED');

  // Forged JWT socket tries request:accept
  const forgedErrPromise = waitForSocketEvent(forgedSocket, 'request:accept_error');
  forgedSocket.emit('request:accept', { requestId: seededReq.id, driverId: driver1Id });
  const forgedErr = await forgedErrPromise;
  assert.equal(forgedErr.data.code, 'UNAUTHORIZED');

  // Unauthenticated socket tries request:reject
  const rejectErrPromise = waitForSocketEvent(anonSocket, 'request:reject_error');
  anonSocket.emit('request:reject', { requestId: seededReq.id, driverId: driver1Id });
  const rejectErr = await rejectErrPromise;
  assert.equal(rejectErr.data.code, 'UNAUTHORIZED');

  // Unauthenticated socket tries trip:status_update
  const statusErrPromise = waitForSocketEvent(anonSocket, 'trip:status_error');
  anonSocket.emit('trip:status_update', {
    requestId: seededReq.id,
    driverId: driver1Id,
    status: RequestStatus.COMPLETED,
  });
  const statusErr = await statusErrPromise;
  assert.equal(statusErr.data.code, 'UNAUTHORIZED');

  // Unauthenticated socket tries driver:location_update spoofing driver1 coordinates
  const amb1Before = await prisma.ambulance.findUnique({ where: { id: amb1Id } });
  anonSocket.emit('driver:location_update', { driverId: driver1Id, lat: 22.999, lng: 80.999 });
  await new Promise((r) => setTimeout(r, 50));
  const amb1AfterLoc = await prisma.ambulance.findUnique({ where: { id: amb1Id } });
  assert.equal(amb1AfterLoc?.currentLat, amb1Before?.currentLat, 'Unauthenticated socket must not mutate driver coordinates');

  // Verify database state is completely untouched
  const unchangedReq = await prisma.emergencyRequest.findUnique({ where: { id: seededReq.id } });
  assert.equal(unchangedReq?.status, RequestStatus.PENDING);
  assert.equal(unchangedReq?.driverId ?? null, null);
  const amb1 = await prisma.ambulance.findUnique({ where: { id: amb1Id } });
  assert.equal(amb1?.isAvailable, true);

  // Clean up test request
  await prisma.emergencyRequest.update({ where: { id: seededReq.id }, data: { status: RequestStatus.CANCELLED } });
});

test('2. Non-driver roles and conflicting driverId are rejected on request:accept', async () => {
  const patientSock = await connectSocketWithHandshake('sock-pat-role', patientToken);
  const hospitalSock = await connectSocketWithHandshake('sock-hosp-role', hospitalAdminToken);
  const operatorSock = await connectSocketWithHandshake('sock-op-role', operatorAdminToken);
  const superAdminSock = await connectSocketWithHandshake('sock-sa-role', superAdminToken);
  const driver1Sock = await connectSocketWithHandshake('sock-d1-mismatch', driver1Token);
  const driver2Sock = await connectSocketWithHandshake('sock-d2-unoffered', driver2Token);

  capturedRoomEmits.length = 0;

  // Create legacy socket-* SOS offer via authenticated patient sos:trigger
  const initPromise = waitForSocketEvent(patientSock, 'sos:initiated', 'sos:error');
  patientSock.emit('sos:trigger', {
    patientId,
    lat: 21.1458,
    lng: 79.0882,
    tripType: 'SOS',
    ambulanceType: AmbulanceType.BASIC_LIFE_SUPPORT,
    hospitalId,
    isDemo: true,
    idempotencyKey: `socket-sec-legacy-${Date.now()}`,
  });
  const initRes = await initPromise;
  assert.equal(initRes.event, 'sos:initiated');
  legacyDemoReqId = initRes.data.request.id;

  // Wait for sos:trigger async dispatch step to deliver request:new & hospital:new_emergency
  await waitForCapturedRoomEvent('request:new', (e) => e.payload?.id === legacyDemoReqId);
  await waitForCapturedRoomEvent('hospital:new_emergency', (e) => e.payload?.request?.id === legacyDemoReqId);

  // Verify request:new was emitted ONLY to nearest eligible Driver 1's room (not Driver 2, not global)
  const newOfferEmits = capturedRoomEmits.filter((e) => e.event === 'request:new');
  assert.equal(newOfferEmits.length, 1);
  assert.equal(newOfferEmits[0].room, `driver:${driver1Id}`);
  assert.equal(newOfferEmits[0].payload.id, legacyDemoReqId);
  assert.equal(newOfferEmits[0].payload.requestId, legacyDemoReqId);

  // Verify hospital:new_emergency was scoped ONLY to hospital:${hospitalId} and NEVER hospital_room
  const hospNewEmits = capturedRoomEmits.filter((e) => e.event === 'hospital:new_emergency');
  assert.ok(hospNewEmits.length >= 1);
  assert.ok(hospNewEmits.every((e) => e.room === `hospital:${hospitalId}`));
  assert.equal(capturedRoomEmits.some((e) => e.room === 'hospital_room'), false, 'Patient/emergency data must NOT leak to global hospital_room');

  // 2a. Patient socket tries request:accept (even with forged role/driverId in payload) -> REJECTED
  const patErrP = waitForSocketEvent(patientSock, 'request:accept_error');
  patientSock.emit('request:accept', { requestId: legacyDemoReqId, driverId: driver1Id, role: 'DRIVER' });
  const patErr = await patErrP;
  assert.equal(patErr.data.code, 'FORBIDDEN_ROLE');

  // 2b. Hospital Admin socket tries request:accept -> REJECTED
  const hospErrP = waitForSocketEvent(hospitalSock, 'request:accept_error');
  hospitalSock.emit('request:accept', { requestId: legacyDemoReqId, driverId: hospitalAdminId });
  const hospErr = await hospErrP;
  assert.equal(hospErr.data.code, 'FORBIDDEN_ROLE');

  // 2c. Operator Admin socket tries request:accept -> REJECTED
  const opErrP = waitForSocketEvent(operatorSock, 'request:accept_error');
  operatorSock.emit('request:accept', { requestId: legacyDemoReqId, driverId: operatorAdminId });
  const opErr = await opErrP;
  assert.equal(opErr.data.code, 'FORBIDDEN_ROLE');

  // 2d. Super Admin socket tries request:accept -> REJECTED
  const saErrP = waitForSocketEvent(superAdminSock, 'request:accept_error');
  superAdminSock.emit('request:accept', { requestId: legacyDemoReqId, driverId: driver1Id });
  const saErr = await saErrP;
  assert.equal(saErr.data.code, 'FORBIDDEN_ROLE');

  // 2d. Offered Driver 1 passes a conflicting client-supplied driverId -> REJECTED
  const mismatchErrP = waitForSocketEvent(driver1Sock, 'request:accept_error');
  driver1Sock.emit('request:accept', { requestId: legacyDemoReqId, driverId: driver2Id });
  const mismatchErr = await mismatchErrP;
  assert.equal(mismatchErr.data.code, 'DRIVER_IDENTITY_MISMATCH');

  // 2e. Authenticated Driver 2 who was NOT offered the request tries request:accept -> REJECTED
  const unofferedErrP = waitForSocketEvent(driver2Sock, 'request:accept_error');
  driver2Sock.emit('request:accept', { requestId: legacyDemoReqId });
  const unofferedErr = await unofferedErrP;
  assert.equal(unofferedErr.data.code, 'UNAUTHORIZED_DRIVER');

  // Request must still be PENDING
  const reqAfter = await prisma.emergencyRequest.findUnique({ where: { id: legacyDemoReqId } });
  assert.equal(reqAfter?.status, RequestStatus.PENDING);
  assert.equal(reqAfter?.driverId ?? null, null);
});

test('3. Valid offered driver accepts legacy socket-* offer (identity derived from socket) and restricted broadcasts hold', async () => {
  capturedRoomEmits.length = 0;
  capturedGlobalEmits.length = 0;

  const driver1Sock = await connectSocketWithHandshake('sock-d1-valid', driver1Token);
  const acceptResP = waitForSocketEvent(driver1Sock, 'request:accept_success', 'request:accept_error');

  // DriverDashboard style emit: does NOT need client driverId; server derives it from authUser.id
  driver1Sock.emit('request:accept', { requestId: legacyDemoReqId });
  const acceptRes = await acceptResP;

  assert.equal(acceptRes.event, 'request:accept_success', `Expected accept_success, got ${JSON.stringify(acceptRes.data)}`);
  assert.equal(acceptRes.data.request.id, legacyDemoReqId);
  assert.equal(acceptRes.data.request.status, RequestStatus.ACCEPTED);
  assert.equal(acceptRes.data.request.driverId, driver1Id);
  assert.equal(acceptRes.data.request.patient?.passwordHash, undefined, 'Sensitive passwordHash must be stripped');

  // Verify DB updated atomically
  const updatedReq = await prisma.emergencyRequest.findUnique({ where: { id: legacyDemoReqId } });
  assert.equal(updatedReq?.status, RequestStatus.ACCEPTED);
  assert.equal(updatedReq?.driverId, driver1Id);

  const updatedAmb = await prisma.ambulance.findUnique({ where: { id: amb1Id } });
  assert.equal(updatedAmb?.isAvailable, false);

  // Verify broadcasts went ONLY to intended authenticated rooms and NOT hospital_room / global io.emit
  assert.equal(capturedGlobalEmits.some((e) => e.event === 'request:claimed'), false, 'request:claimed must not be broadcast globally via io.emit');
  assert.equal(
    capturedRoomEmits.some((e) => e.room === 'hospital_room' && e.event === 'hospital:emergency_claimed'),
    false,
    'hospital:emergency_claimed must not leak to global hospital_room'
  );
  assert.ok(
    capturedRoomEmits.some((e) => e.room === `patient:${patientId}` && e.event === 'request:accepted'),
    'Assigned patient room must receive request:accepted'
  );
  assert.ok(
    capturedRoomEmits.some((e) => e.room === `hospital:${hospitalId}` && e.event === 'hospital:emergency_claimed'),
    'Target hospital room must receive hospital:emergency_claimed'
  );
  assert.equal(
    capturedRoomEmits.some((e) => e.room === `hospital:${otherHospitalId}`),
    false,
    'Unrelated hospital room must NOT receive emergency events'
  );
  assert.equal(
    capturedRoomEmits.some((e) => e.room === `driver:${uninvolvedDriverId}` && e.event === 'request:claimed'),
    false,
    'Uninvolved driver outside candidate pool must NOT receive request:claimed'
  );

  // Clean up / complete via authorized trip:status_update (unassigned driver2 rejected first)
  const driver2Sock = await connectSocketWithHandshake('sock-d2-status-forbid', driver2Token);
  const statusForbidP = waitForSocketEvent(driver2Sock, 'trip:status_error');
  driver2Sock.emit('trip:status_update', { requestId: legacyDemoReqId, status: RequestStatus.COMPLETED });
  const statusForbid = await statusForbidP;
  assert.equal(statusForbid.data.code, 'FORBIDDEN_DRIVER');

  // Assigned driver1 completes trip without sending driverId (matching DriverDashboard)
  const statusOkP = waitForSocketEvent(driver1Sock, 'trip:status_success', 'trip:status_error');
  driver1Sock.emit('trip:status_update', { requestId: legacyDemoReqId, status: RequestStatus.COMPLETED });
  const statusOk = await statusOkP;
  assert.equal(statusOk.event, 'trip:status_success');
  assert.equal(statusOk.data.request.status, RequestStatus.COMPLETED);
  assert.equal(
    capturedRoomEmits.some((e) => e.room === 'hospital_room' && e.event === 'hospital:emergency_status_changed'),
    false,
    'hospital:emergency_status_changed must not leak to global hospital_room'
  );

  // Ambulance 1 is freed again
  const freedAmb = await prisma.ambulance.findUnique({ where: { id: amb1Id } });
  assert.equal(freedAmb?.isAvailable, true);
});

test('4. Reject escalation moves offer to Driver 2 and revokes Driver 1 from accepting afterward', async () => {
  const patientSock = await connectSocketWithHandshake('sock-pat-esc', patientToken);
  const driver1Sock = await connectSocketWithHandshake('sock-d1-esc', driver1Token);
  const driver2Sock = await connectSocketWithHandshake('sock-d2-esc', driver2Token);

  capturedRoomEmits.length = 0;

  const initP = waitForSocketEvent(patientSock, 'sos:initiated', 'sos:error');
  patientSock.emit('sos:trigger', {
    patientId,
    lat: 21.1458,
    lng: 79.0882,
    tripType: 'SOS',
    ambulanceType: AmbulanceType.BASIC_LIFE_SUPPORT,
    hospitalId,
    isDemo: true,
    idempotencyKey: `socket-sec-esc-${Date.now()}`,
  });
  const initRes = await initP;
  assert.equal(initRes.event, 'sos:initiated');
  const reqId = initRes.data.request.id;
  await waitForCapturedRoomEvent('request:new', (e) => e.payload?.id === reqId && e.room === `driver:${driver1Id}`);

  // Driver 1 declines the offer
  driver1Sock.emit('request:reject', { requestId: reqId, reason: 'DRIVER_DECLINED' });
  const d2Offer = await waitForCapturedRoomEvent('request:new', (e) => e.payload?.id === reqId && e.room === `driver:${driver2Id}`);
  assert.ok(d2Offer, 'Next candidate driver2 room must receive escalated offer');

  // Driver 1 tries to accept AFTER declining and passing offer to Driver 2 -> REJECTED
  const d1LateErrP = waitForSocketEvent(driver1Sock, 'request:accept_error');
  driver1Sock.emit('request:accept', { requestId: reqId });
  const d1LateErr = await d1LateErrP;
  assert.equal(d1LateErr.data.code, 'UNAUTHORIZED_DRIVER');

  // Offered Driver 2 accepts -> SUCCEEDS
  const d2OkP = waitForSocketEvent(driver2Sock, 'request:accept_success', 'request:accept_error');
  driver2Sock.emit('request:accept', { requestId: reqId });
  const d2Ok = await d2OkP;
  assert.equal(d2Ok.event, 'request:accept_success');
  assert.equal(d2Ok.data.request.driverId, driver2Id);

  // Clean up
  const d2DoneP = waitForSocketEvent(driver2Sock, 'trip:status_success', 'trip:status_error');
  driver2Sock.emit('trip:status_update', { requestId: reqId, status: RequestStatus.COMPLETED });
  await d2DoneP;
});

test('5. Duplicate & simultaneous legacy socket request:accept allows at most one assignment', async () => {
  const patientSock = await connectSocketWithHandshake('sock-pat-race', patientToken);
  const d1SockA = await connectSocketWithHandshake('sock-d1-race-a', driver1Token);
  const d1SockB = await connectSocketWithHandshake('sock-d1-race-b', driver1Token);

  const initP = waitForSocketEvent(patientSock, 'sos:initiated', 'sos:error');
  patientSock.emit('sos:trigger', {
    patientId,
    lat: 21.1458,
    lng: 79.0882,
    tripType: 'SOS',
    ambulanceType: AmbulanceType.BASIC_LIFE_SUPPORT,
    hospitalId,
    isDemo: true,
    idempotencyKey: `socket-sec-race-${Date.now()}`,
  });
  const initRes = await initP;
  const raceReqId = initRes.data.request.id;
  await waitForCapturedRoomEvent('request:new', (e) => e.payload?.id === raceReqId && e.room === `driver:${driver1Id}`);

  capturedRoomEmits.length = 0;

  const pA = waitForSocketEvent(d1SockA, 'request:accept_success', 'request:accept_error');
  const pB = waitForSocketEvent(d1SockB, 'request:accept_success', 'request:accept_error');

  // Trigger two simultaneous accept attempts
  d1SockA.emit('request:accept', { requestId: raceReqId });
  d1SockB.emit('request:accept', { requestId: raceReqId });

  const [resA, resB] = await Promise.all([pA, pB]);
  const successes = [resA, resB].filter((r) => r.event === 'request:accept_success');
  const failures = [resA, resB].filter((r) => r.event === 'request:accept_error');

  assert.equal(successes.length, 1, 'Exactly one concurrent acceptance must succeed');
  assert.equal(failures.length, 1, 'The duplicate concurrent acceptance must fail cleanly');
  assert.equal(failures[0].data.code, 'REQUEST_ALREADY_ASSIGNED');

  // Verify request:accepted sent to patient only once
  const patientAcceptedEmits = capturedRoomEmits.filter(
    (e) => e.room === `patient:${patientId}` && e.event === 'request:accepted'
  );
  assert.equal(patientAcceptedEmits.length, 1, 'Patient must receive request:accepted exactly once');

  // Complete & release ambulance
  const doneP = waitForSocketEvent(d1SockA, 'trip:status_success', 'trip:status_error');
  d1SockA.emit('trip:status_update', { requestId: raceReqId, status: RequestStatus.COMPLETED });
  await doneP;
});

test('6. DispatchAttempt flow enforces offer ownership via Socket AND remains concurrent-safe with REST', async () => {
  // Create non-demo production EmergencyRequest and dispatch offers via dispatchEngine
  const prodReq = await prisma.emergencyRequest.create({
    data: {
      patientId,
      hospitalId,
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      status: RequestStatus.SEARCHING,
      tripType: 'SOS',
      requiredAmbulanceType: AmbulanceType.BASIC_LIFE_SUPPORT,
      isDemo: false,
    },
  });

  const d1Record = await prisma.user.findUnique({ where: { id: driver1Id } });
  const dp1Record = await prisma.driverProfile.findUnique({ where: { id: driver1ProfileId } });
  const a1Record = await prisma.ambulance.findUnique({ where: { id: amb1Id } });
  const h1Record = await prisma.hospital.findUnique({ where: { id: hospitalId } });

  const d2Record = await prisma.user.findUnique({ where: { id: driver2Id } });
  const dp2Record = await prisma.driverProfile.findUnique({ where: { id: driver2ProfileId } });
  const a2Record = await prisma.ambulance.findUnique({ where: { id: amb2Id } });
  const opRecord = await prisma.ambulanceOperator.findUnique({ where: { id: operatorId } });

  const attempt1 = await dispatchOfferToCandidate(
    prodReq.id,
    {
      ambulance: a1Record,
      driver: d1Record,
      driverProfile: dp1Record,
      organization: {
        type: 'HOSPITAL',
        id: h1Record!.id,
        name: h1Record!.name,
        verificationState: h1Record!.verificationState,
        isDemo: false,
      },
      distanceKm: 0.2,
    },
    45
  );

  // Driver 2 (NOT offered yet) tries to accept prodReq via socket -> REJECTED
  const driver2Sock = await connectSocketWithHandshake('sock-d2-prod-forbid', driver2Token);
  const unofferedProdP = waitForSocketEvent(driver2Sock, 'request:accept_error');
  driver2Sock.emit('request:accept', { requestId: prodReq.id });
  const unofferedProd = await unofferedProdP;
  assert.equal(unofferedProd.data.code, 'UNAUTHORIZED_DRIVER');

  // REST check preserved: Driver 2 calling REST endpoint for attempt1 MUST still fail with 403
  const restForbidRes = await fetch(`${baseUrl}/api/v1/sos/offers/${attempt1.id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driver2Token}` },
  });
  assert.equal(restForbidRes.status, 403);

  // Now also offer attempt2 to Driver 2 to test Socket vs REST simultaneous race!
  const attempt2 = await dispatchOfferToCandidate(
    prodReq.id,
    {
      ambulance: a2Record,
      driver: d2Record,
      driverProfile: dp2Record,
      organization: {
        type: 'PRIVATE_OPERATOR',
        id: opRecord!.id,
        name: opRecord!.name,
        verificationState: opRecord!.verificationState,
        isDemo: false,
      },
      distanceKm: 1.0,
    },
    45
  );

  const driver1Sock = await connectSocketWithHandshake('sock-d1-prod-race', driver1Token);
  const sockRaceP = waitForSocketEvent(driver1Sock, 'request:accept_success', 'request:accept_error');
  const restRaceP = fetch(`${baseUrl}/api/v1/sos/offers/${attempt2.id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driver2Token}` },
  }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));

  driver1Sock.emit('request:accept', { requestId: prodReq.id });

  const [sockOutcome, restOutcome] = await Promise.all([sockRaceP, restRaceP]);
  const sockWon = sockOutcome.event === 'request:accept_success';
  const restWon = restOutcome.status === 200;

  assert.equal(
    Number(sockWon) + Number(restWon),
    1,
    `Exactly one of Socket or REST concurrent acceptance must win (sock=${sockOutcome.event}, rest=${restOutcome.status})`
  );

  // Verify only ONE EmergencyTrip created for prodReq
  const trips = await prisma.emergencyTrip.findMany({ where: { requestId: prodReq.id } });
  assert.equal(trips.length, 1, 'Concurrent Socket + REST race must produce exactly one EmergencyTrip');

  const finalReq = await prisma.emergencyRequest.findUnique({ where: { id: prodReq.id } });
  assert.equal(finalReq?.status, RequestStatus.ACCEPTED);

  // Complete winning trip so ambulances return to available
  const winnerToken = sockWon ? driver1Token : driver2Token;
  await fetch(`${baseUrl}/api/v1/sos/trips/${trips[0].id}/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${winnerToken}`,
    },
    body: JSON.stringify({ status: 'COMPLETED' }),
  });
});

test('7. Suspended driver socket cannot accept request and unoffered test-workflow requests cannot be hijacked', async () => {
  // Controlled test-workflow request (status PENDING, no offer created)
  const testWorkflowReq = await prisma.emergencyRequest.create({
    data: {
      patientId,
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      category: 'EMERGENCY_TEST_WORKFLOW',
      status: RequestStatus.PENDING,
      isDemo: true,
    },
  });

  const driver1Sock = await connectSocketWithHandshake('sock-d1-hijack-check', driver1Token);
  const hijackErrP = waitForSocketEvent(driver1Sock, 'request:accept_error');
  driver1Sock.emit('request:accept', { requestId: testWorkflowReq.id });
  const hijackErr = await hijackErrP;
  assert.equal(hijackErr.data.code, 'UNAUTHORIZED_DRIVER');

  // Suspended driver with pre-connected socket is rejected
  await prisma.user.update({ where: { id: driver1Id }, data: { isSuspended: true } });
  const suspErrP = waitForSocketEvent(driver1Sock, 'request:accept_error');
  driver1Sock.emit('request:accept', { requestId: testWorkflowReq.id });
  const suspErr = await suspErrP;
  assert.equal(suspErr.data.code, 'FORBIDDEN_DRIVER_STATUS');

  await prisma.user.update({ where: { id: driver1Id }, data: { isSuspended: false } });
  await prisma.emergencyRequest.update({ where: { id: testWorkflowReq.id }, data: { status: RequestStatus.CANCELLED } });
});
