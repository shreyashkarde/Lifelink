process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { EventEmitter } from 'events';
import { Server } from 'socket.io';
import * as bcrypt from 'bcryptjs';
import {
  Role,
  VerificationState,
  VerificationStatus,
  RequestStatus,
  DispatchAttemptStatus,
  AppointmentStatus,
  BedStatus,
  WardType,
} from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { generateTokens } from '../src/services/tokenService';
import { setupSocketHandlers, broadcastToHospital } from '../src/socket';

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

interface EmittedRoomEvent {
  room: string;
  event: string;
  payload: any;
}

let server: http.Server;
let ioServer: Server;
let baseUrl: string;

const capturedRoomEmits: EmittedRoomEvent[] = [];
const capturedGlobalEmits: Array<{ event: string; payload: any }> = [];

let patientAId: string;
let patientAToken: string;
let patientBId: string;
let patientBToken: string;

let driverAId: string;
let driverAToken: string;
let driverBId: string;
let driverBToken: string;
let ambAId: string;

let doctorAId: string;
let doctorAUserId: string;
let doctorAToken: string;

let hospitalAId: string;
let hospitalAdminAId: string;
let hospitalAdminAToken: string;
let bedAId: string;

let hospitalBId: string;
let hospitalAdminBId: string;
let hospitalAdminBToken: string;

let operatorAId: string;
let operatorAdminAToken: string;
let operatorBAdminToken: string;

let superAdminId: string;
let superAdminToken: string;

let emergencyReqAId: string;
let emergencyReqBId: string;
let testWorkflowReqAId: string;
let offerAttemptAId: string;
let appointmentAId: string;
let slotAId: string;
let contactAId: string;
let notificationAId: string;

async function connectSocketWithHandshake(id: string, token?: string): Promise<MockSocket> {
  const sock = new MockSocket(id, token);
  const nsp = ioServer.of('/') as any;
  await new Promise<void>((resolve, reject) => {
    nsp.run(sock, (err?: Error) => (err ? reject(err) : resolve()));
  });
  const connectionListeners = ioServer.listeners('connection');
  assert.ok(connectionListeners.length > 0);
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
      reject(new Error(`Timeout waiting for ${successEvent}/${errorEvent}`));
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

test.before(async () => {
  inMemoryDb.clear();

  server = http.createServer(app);
  ioServer = new Server(server, { cors: { origin: '*' } });
  setupSocketHandlers(ioServer);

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

  const pwHash = bcrypt.hashSync('PrivacyTest#2026', 10);

  // Super Admin
  const sa = await prisma.user.create({
    data: {
      name: 'Platform Super Admin',
      email: 'super.privacy@lifelink.in',
      phone: '+919800000001',
      passwordHash: pwHash,
      role: Role.SUPER_ADMIN,
      isActive: true,
    },
  });
  superAdminId = sa.id;
  superAdminToken = generateTokens({ id: sa.id, email: sa.email, role: sa.role, name: sa.name }).accessToken;

  // Hospital Admin A + Hospital A
  const ha = await prisma.user.create({
    data: {
      name: 'Admin Hospital A',
      email: 'admin.a.privacy@lifelink.in',
      phone: '+919800000002',
      passwordHash: pwHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });
  hospitalAdminAId = ha.id;

  const hospA = await prisma.hospital.create({
    data: {
      name: 'Nagpur Hospital Alpha',
      address: 'Sitabuldi, Nagpur',
      contactNumber: '+917122220001',
      lat: 21.1458,
      lng: 79.0882,
      adminUserId: ha.id,
      availableBeds: 5,
      totalBeds: 10,
      verificationState: VerificationState.VERIFIED,
    },
  });
  hospitalAId = hospA.id;
  await prisma.user.update({ where: { id: ha.id }, data: { hospitalId: hospA.id } });
  hospitalAdminAToken = generateTokens({
    id: ha.id,
    email: ha.email,
    role: ha.role,
    name: ha.name,
    hospitalId: hospA.id,
  }).accessToken;

  const bedA = await prisma.hospitalBed.create({
    data: {
      hospitalId: hospA.id,
      bedNumber: 'ICU-101',
      ward: WardType.ICU,
      status: BedStatus.AVAILABLE,
      category: 'ICU',
    },
  });
  bedAId = bedA.id;

  // Hospital Admin B + Hospital B
  const hb = await prisma.user.create({
    data: {
      name: 'Admin Hospital B',
      email: 'admin.b.privacy@lifelink.in',
      phone: '+919800000003',
      passwordHash: pwHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });
  hospitalAdminBId = hb.id;

  const hospB = await prisma.hospital.create({
    data: {
      name: 'Nagpur Hospital Beta',
      address: 'Dharampeth, Nagpur',
      contactNumber: '+917122220002',
      lat: 21.14,
      lng: 79.06,
      adminUserId: hb.id,
      availableBeds: 3,
      totalBeds: 6,
      verificationState: VerificationState.VERIFIED,
    },
  });
  hospitalBId = hospB.id;
  await prisma.user.update({ where: { id: hb.id }, data: { hospitalId: hospB.id } });
  hospitalAdminBToken = generateTokens({
    id: hb.id,
    email: hb.email,
    role: hb.role,
    name: hb.name,
    hospitalId: hospB.id,
  }).accessToken;

  // Operators A & B
  const opAdminA = await prisma.user.create({
    data: {
      name: 'Operator Admin A',
      email: 'op.a.privacy@lifelink.in',
      phone: '+919800000004',
      passwordHash: pwHash,
      role: Role.OPERATOR_ADMIN,
      isActive: true,
    },
  });
  const opA = await prisma.ambulanceOperator.create({
    data: {
      name: 'Nagpur Swift Fleet A',
      tradeLicense: 'TRD-A-001',
      contactPhone: '+917122330001',
      email: opAdminA.email,
      address: 'Nagpur West',
      adminUserId: opAdminA.id,
      verificationState: VerificationState.VERIFIED,
    },
  });
  operatorAId = opA.id;
  operatorAdminAToken = generateTokens({
    id: opAdminA.id,
    email: opAdminA.email,
    role: opAdminA.role,
    name: opAdminA.name,
  }).accessToken;

  const opAdminB = await prisma.user.create({
    data: {
      name: 'Operator Admin B',
      email: 'op.b.privacy@lifelink.in',
      phone: '+919800000005',
      passwordHash: pwHash,
      role: Role.OPERATOR_ADMIN,
      isActive: true,
    },
  });
  await prisma.ambulanceOperator.create({
    data: {
      name: 'Nagpur Swift Fleet B',
      tradeLicense: 'TRD-B-002',
      contactPhone: '+917122330002',
      email: opAdminB.email,
      address: 'Nagpur East',
      adminUserId: opAdminB.id,
      verificationState: VerificationState.VERIFIED,
    },
  });
  operatorBAdminToken = generateTokens({
    id: opAdminB.id,
    email: opAdminB.email,
    role: opAdminB.role,
    name: opAdminB.name,
  }).accessToken;

  // Patient A & Patient B (note Patient B also shares the exact doctor's display name to test socket impersonation prevention)
  const patA = await prisma.user.create({
    data: {
      name: 'Aarav Patient A',
      email: 'pat.a.privacy@lifelink.in',
      phone: '+919811100001',
      passwordHash: pwHash,
      role: Role.PATIENT,
      isActive: true,
    },
  });
  patientAId = patA.id;
  patientAToken = generateTokens({ id: patA.id, email: patA.email, role: patA.role, name: patA.name }).accessToken;

  await prisma.patientProfile.create({
    data: {
      userId: patA.id,
      bloodGroup: 'O-',
      allergies: 'Penicillin anaphylaxis',
      medicalConditions: 'Type 1 Diabetes',
      medicalNotes: 'Insulin pump dependent',
      consentEmergencySharing: true,
    },
  });

  const cA = await prisma.emergencyContact.create({
    data: {
      patientId: patA.id,
      name: 'Primary Family Contact A',
      phone: '+919811199999',
      relation: 'Spouse',
    },
  });
  contactAId = cA.id;

  const patB = await prisma.user.create({
    data: {
      name: 'Dr. Kavita Rao', // Intentionally matches doctorA name to test doctor:register socket hijack block
      email: 'pat.b.privacy@lifelink.in',
      phone: '+919811100002',
      passwordHash: pwHash,
      role: Role.PATIENT,
      isActive: true,
    },
  });
  patientBId = patB.id;
  patientBToken = generateTokens({ id: patB.id, email: patB.email, role: patB.role, name: patB.name }).accessToken;

  await prisma.patientProfile.create({
    data: {
      userId: patB.id,
      bloodGroup: 'AB+',
      allergies: 'Latex',
      consentEmergencySharing: true,
    },
  });

  // Driver A & Driver B
  const drvA = await prisma.user.create({
    data: {
      name: 'Ramesh Driver A',
      email: 'drv.a.privacy@lifelink.in',
      phone: '+919822200001',
      passwordHash: pwHash,
      role: Role.DRIVER,
      isActive: true,
    },
  });
  driverAId = drvA.id;
  driverAToken = generateTokens({ id: drvA.id, email: drvA.email, role: drvA.role, name: drvA.name }).accessToken;

  const dpA = await prisma.driverProfile.create({
    data: {
      userId: drvA.id,
      licenseNumber: 'MH31-PRIV-2026',
      licenseExpiry: new Date(Date.now() + 365 * 86400 * 1000),
      verificationState: VerificationState.VERIFIED,
      organizationType: 'HOSPITAL',
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
      hospitalId: hospA.id,
      isDemo: false,
    },
  });

  const ambA = await prisma.ambulance.create({
    data: {
      driverId: drvA.id,
      vehicleNumber: 'MH-31-PRIV-01',
      ambulanceType: 'ADVANCED_LIFE_SUPPORT',
      isAvailable: true,
      currentLat: 21.146,
      currentLng: 79.089,
      hospitalId: hospA.id,
      operatorId: opA.id,
      verificationStatus: VerificationStatus.APPROVED,
      verificationState: VerificationState.VERIFIED,
      maintenanceStatus: 'OPERATIONAL',
    },
  });
  ambAId = ambA.id;

  await prisma.driverVehicleAssignment.create({
    data: {
      driverId: dpA.id,
      ambulanceId: ambA.id,
      isCurrent: true,
    },
  });

  const drvB = await prisma.user.create({
    data: {
      name: 'Mahesh Driver B',
      email: 'drv.b.privacy@lifelink.in',
      phone: '+919822200002',
      passwordHash: pwHash,
      role: Role.DRIVER,
      isActive: true,
    },
  });
  driverBId = drvB.id;
  driverBToken = generateTokens({ id: drvB.id, email: drvB.email, role: drvB.role, name: drvB.name }).accessToken;

  // Doctor A (affiliated ONLY with Hospital A, and treated Patient A only)
  const docUser = await prisma.user.create({
    data: {
      name: 'Dr. Kavita Rao',
      email: 'doc.a.privacy@lifelink.in',
      phone: '+919833300001',
      passwordHash: pwHash,
      role: Role.DOCTOR,
      hospitalId: hospA.id,
      isActive: true,
    },
  });
  doctorAUserId = docUser.id;

  const docA = await prisma.doctor.create({
    data: {
      userId: docUser.id,
      hospitalId: hospA.id,
      name: 'Dr. Kavita Rao',
      specialization: 'Cardiology',
      isActive: true,
      verificationStatus: 'VERIFIED_PARTNER',
    },
  });
  doctorAId = docA.id;
  doctorAToken = generateTokens({
    id: docUser.id,
    email: docUser.email,
    role: docUser.role,
    name: docUser.name,
    doctorId: docA.id,
    hospitalId: hospA.id,
  }).accessToken;

  const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  const slotA = await prisma.doctorSlot.create({
    data: {
      doctorId: docA.id,
      date: tomorrow,
      startTime: '10:00',
      endTime: '11:00',
      maxPatients: 4,
      bookedCount: 1,
    },
  });
  slotAId = slotA.id;

  const apptA = await prisma.appointment.create({
    data: {
      patientId: patA.id,
      doctorId: docA.id,
      hospitalId: hospA.id,
      slotId: slotA.id,
      tokenNumber: 1,
      status: AppointmentStatus.CONFIRMED,
      symptoms: 'Palpitations',
    },
  });
  appointmentAId = apptA.id;

  // Emergency Request A (in OFFERED stage to Driver A — not yet accepted)
  const reqA = await prisma.emergencyRequest.create({
    data: {
      patientId: patA.id,
      hospitalId: hospA.id,
      operatorId: opA.id,
      ambulanceId: ambA.id,
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      pickupAddress: 'Zero Mile, Nagpur',
      status: RequestStatus.OFFERED,
      category: 'CARDIAC',
    },
  });
  emergencyReqAId = reqA.id;

  const attemptA = await prisma.dispatchAttempt.create({
    data: {
      requestId: reqA.id,
      ambulanceId: ambA.id,
      driverId: drvA.id,
      status: DispatchAttemptStatus.OFFERED,
      distanceKm: 1.5,
      expiresAt: new Date(Date.now() + 60000),
    },
  });
  offerAttemptAId = attemptA.id;

  // Demo Test Workflow SOS owned by Patient A
  const testReqA = await prisma.emergencyRequest.create({
    data: {
      patientId: patA.id,
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      pickupAddress: 'Test Drill Location, Nagpur',
      status: RequestStatus.REQUESTED,
      isDemo: true,
    },
  });
  testWorkflowReqAId = testReqA.id;

  // Emergency Request B (assigned ONLY to Hospital B)
  const reqB = await prisma.emergencyRequest.create({
    data: {
      patientId: patB.id,
      hospitalId: hospB.id,
      pickupLat: 21.14,
      pickupLng: 79.06,
      pickupAddress: 'Dharampeth, Nagpur',
      status: RequestStatus.ACCEPTED,
      category: 'TRAUMA',
    },
  });
  emergencyReqBId = reqB.id;

  // Notification belonging ONLY to Patient A
  const notifA = await prisma.notification.create({
    data: {
      recipientId: patA.id,
      recipientRole: Role.PATIENT,
      title: 'Private Test Notification',
      message: 'Confidential update for Patient A',
      type: 'EMERGENCY_ALERT',
    },
  });
  notificationAId = notifA.id;
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

// ============================================================================
// 1. PATIENT PRIVACY: Patient A != Patient B across all patient resources
// ============================================================================
test('1. Patient B is blocked from Patient A SOS, test-workflow, appointments, contacts, and notifications', async () => {
  const sosRes = await fetch(`${baseUrl}/api/v1/sos/${emergencyReqAId}`, {
    headers: { Authorization: `Bearer ${patientBToken}` },
  });
  assert.equal(sosRes.status, 403);

  const testLocRes = await fetch(`${baseUrl}/api/v1/sos/test-workflow/send-location`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${patientBToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: testWorkflowReqAId, confirmedByUser: true }),
  });
  assert.equal(testLocRes.status, 403);

  const testCallRes = await fetch(`${baseUrl}/api/v1/sos/test-workflow/call-action`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${patientBToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: testWorkflowReqAId }),
  });
  assert.equal(testCallRes.status, 403);

  const testResultsRes = await fetch(`${baseUrl}/api/v1/sos/test-workflow/results/${testWorkflowReqAId}`, {
    headers: { Authorization: `Bearer ${patientBToken}` },
  });
  assert.equal(testResultsRes.status, 403);

  const apptDetailRes = await fetch(`${baseUrl}/api/v1/appointments/${appointmentAId}`, {
    headers: { Authorization: `Bearer ${patientBToken}` },
  });
  assert.equal(apptDetailRes.status, 403);

  const apptListRes = await fetch(`${baseUrl}/api/v1/appointments`, {
    headers: { Authorization: `Bearer ${patientBToken}` },
  });
  assert.equal(apptListRes.status, 200);
  const apptList = (await apptListRes.json()) as any[];
  assert.equal(apptList.some((a) => a.patientId === patientAId), false);

  const contactRes = await fetch(`${baseUrl}/api/v1/emergency-contacts/${contactAId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${patientBToken}` },
  });
  assert.ok([403, 404].includes(contactRes.status), `Expected 403 or 404 for cross-patient contact delete, got ${contactRes.status}`);

  const notifReadRes = await fetch(`${baseUrl}/api/v1/notifications/${notificationAId}/read`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${patientBToken}` },
  });
  assert.equal(notifReadRes.status, 403);

  const historyRes = await fetch(`${baseUrl}/api/v1/requests/history`, {
    headers: { Authorization: `Bearer ${patientAToken}` },
  });
  assert.equal(historyRes.status, 200);
  const historyBody = await historyRes.text();
  assert.equal(historyBody.includes('passwordHash'), false, 'History response must never leak passwordHash');
});

test('2. Trip-share audit-logs endpoint resolves cleanly instead of being shadowed by /:token', async () => {
  const res = await fetch(`${baseUrl}/api/v1/trip-share/audit-logs`, {
    headers: { Authorization: `Bearer ${patientAToken}` },
  });
  assert.equal(res.status, 200);
  const data = (await res.json()) as any;
  assert.ok(Array.isArray(data.logs));
});

// ============================================================================
// 2. DRIVER & FLEET PRIVACY
// ============================================================================
test('3. Unassigned Driver B cannot inspect or accept Driver A offer, ambulance, appointments, or eligibility', async () => {
  const sosRes = await fetch(`${baseUrl}/api/v1/sos/${emergencyReqAId}`, {
    headers: { Authorization: `Bearer ${driverBToken}` },
  });
  assert.equal(sosRes.status, 403);

  const acceptRes = await fetch(`${baseUrl}/api/v1/sos/offers/${offerAttemptAId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverBToken}` },
  });
  assert.equal(acceptRes.status, 403);

  const ambRes = await fetch(`${baseUrl}/api/v1/ambulances/${ambAId}`, {
    headers: { Authorization: `Bearer ${driverBToken}` },
  });
  assert.equal(ambRes.status, 403);

  const patientAmbRes = await fetch(`${baseUrl}/api/v1/ambulances/${ambAId}`, {
    headers: { Authorization: `Bearer ${patientAToken}` },
  });
  assert.equal(patientAmbRes.status, 403);

  const eligRes = await fetch(`${baseUrl}/api/v1/auth/driver-eligibility/${driverAId}`, {
    headers: { Authorization: `Bearer ${driverBToken}` },
  });
  assert.equal(eligRes.status, 403);

  const apptRes = await fetch(`${baseUrl}/api/v1/appointments`, {
    headers: { Authorization: `Bearer ${driverBToken}` },
  });
  assert.equal(apptRes.status, 403);

  // Unrelated Operator B cannot read Operator A dispatch medical profile
  const opTriageRes = await fetch(`${baseUrl}/api/v1/emergency-profile/dispatch/${emergencyReqAId}`, {
    headers: { Authorization: `Bearer ${operatorBAdminToken}` },
  });
  assert.equal(opTriageRes.status, 403);
});

test('4. Pre-acceptance SOS detail minimizes patient clinical/phone data for offered Driver A', async () => {
  const preRes = await fetch(`${baseUrl}/api/v1/sos/${emergencyReqAId}`, {
    headers: { Authorization: `Bearer ${driverAToken}` },
  });
  assert.equal(preRes.status, 200);
  const preData = (await preRes.json()) as any;
  assert.equal(preData.request.patient.name, 'Aarav Patient A');
  assert.equal(preData.request.patient.phone, undefined, 'Pre-acceptance offer must omit patient phone');
  assert.equal(preData.request.patient.patientProfile, null, 'Pre-acceptance offer must omit clinical profile');

  // Accept offer -> during active trip, consented clinical triage IS visible
  const accRes = await fetch(`${baseUrl}/api/v1/sos/offers/${offerAttemptAId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverAToken}` },
  });
  assert.equal(accRes.status, 200);

  const activeRes = await fetch(`${baseUrl}/api/v1/sos/${emergencyReqAId}`, {
    headers: { Authorization: `Bearer ${driverAToken}` },
  });
  assert.equal(activeRes.status, 200);
  const activeData = (await activeRes.json()) as any;
  assert.equal(activeData.request.patient.phone, '+919811100001');
  assert.equal(activeData.request.patient.patientProfile.bloodGroup, 'O-');

  // Complete request -> post-trip Driver A loses clinical/phone access on GET /sos/:id
  await prisma.emergencyRequest.update({
    where: { id: emergencyReqAId },
    data: { status: RequestStatus.COMPLETED },
  });
  const postRes = await fetch(`${baseUrl}/api/v1/sos/${emergencyReqAId}`, {
    headers: { Authorization: `Bearer ${driverAToken}` },
  });
  assert.equal(postRes.status, 200);
  const postData = (await postRes.json()) as any;
  assert.equal(postData.request.patient.phone, undefined, 'Completed trip must stop exposing patient phone');
  assert.equal(postData.request.patient.patientProfile, null, 'Completed trip must stop exposing clinical profile');
});

// ============================================================================
// 3. DOCTOR & HOSPITAL TENANT ISOLATION
// ============================================================================
test('5. Doctor A cannot access unrelated Patient B chart, create fake consultations, or ack Hospital B emergencies', async () => {
  const apptListRes = await fetch(`${baseUrl}/api/v1/appointments`, {
    headers: { Authorization: `Bearer ${doctorAToken}` },
  });
  assert.equal(apptListRes.status, 200);
  const docAppts = (await apptListRes.json()) as any[];
  assert.ok(docAppts.every((a) => a.doctorId === doctorAId));

  const chartRes = await fetch(`${baseUrl}/api/v1/doctor/patients/${patientBId}`, {
    headers: { Authorization: `Bearer ${doctorAToken}` },
  });
  assert.equal(chartRes.status, 403);

  const consultRes = await fetch(`${baseUrl}/api/v1/doctor/consultations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${doctorAToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      patientId: patientBId,
      diagnosis: 'Unauthorized write test',
      clinicalNotes: 'Should fail',
    }),
  });
  assert.equal(consultRes.status, 403);

  const mismatchedConsultRes = await fetch(`${baseUrl}/api/v1/doctor/consultations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${doctorAToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      appointmentId: appointmentAId,
      patientId: patientBId,
      diagnosis: 'Mismatched patient',
      clinicalNotes: 'Should fail',
    }),
  });
  assert.equal(mismatchedConsultRes.status, 403);

  const ackOtherHospRes = await fetch(`${baseUrl}/api/v1/doctor/emergency-cases/${emergencyReqBId}/acknowledge`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${doctorAToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ etaMinutes: 5 }),
  });
  assert.equal(ackOtherHospRes.status, 403);
});

test('6. Hospital Admin B cannot mutate Hospital A slots, bookings, ER bays, clinical verifications, or send cross-hospital notifications', async () => {
  const createSlotRes = await fetch(`${baseUrl}/api/v1/hospitals/doctors/${doctorAId}/slots`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${hospitalAdminBToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      date: new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0],
      startTime: '15:00',
      endTime: '16:00',
    }),
  });
  assert.equal(createSlotRes.status, 403);

  const getSlotsRes = await fetch(`${baseUrl}/api/v1/hospitals/doctors/${doctorAId}/slots`, {
    headers: { Authorization: `Bearer ${hospitalAdminBToken}` },
  });
  assert.equal(getSlotsRes.status, 403);

  const delSlotRes = await fetch(`${baseUrl}/api/v1/hospitals/slots/${slotAId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${hospitalAdminBToken}` },
  });
  assert.equal(delSlotRes.status, 403);

  const crossBookingRes = await fetch(`${baseUrl}/api/v1/hospitals/bookings`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${hospitalAdminBToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ hospitalId: hospitalAId, patientName: 'Injected Patient' }),
  });
  assert.equal(crossBookingRes.status, 403);

  const assignBayRes = await fetch(`${baseUrl}/api/v1/hospitals/requests/${emergencyReqAId}/assign-bay`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${hospitalAdminBToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ assignedBay: 'Hijacked Bay' }),
  });
  assert.equal(assignBayRes.status, 403);

  const verifyFieldRes = await fetch(`${baseUrl}/api/v1/emergency-profile/verify-field`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${hospitalAdminBToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ patientId: patientAId, fieldName: 'bloodGroup', verifiedValue: 'B+' }),
  });
  assert.equal(verifyFieldRes.status, 403);

  const notifyRes = await fetch(`${baseUrl}/api/v1/notifications/send-custom`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${hospitalAdminBToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipientId: patientAId, title: 'Cross Tenant', message: 'Forbidden' }),
  });
  assert.equal(notifyRes.status, 403);
});

// ============================================================================
// 4. SOCKET ROOM ISOLATION & ADMIN AUDIT LOGGING
// ============================================================================
test('7. Socket.IO doctor:register prevents name-matching impersonation and hospital events never leak to hospital_room', async () => {
  // Patient B whose name matches doctorA.name attempts to join doctorA room
  const patBSock = await connectSocketWithHandshake('sock-pat-b', patientBToken);
  const errWait = waitForSocketEvent(patBSock, 'doctor:joined_unused', 'error:unauthorized');
  patBSock.emit('doctor:register', doctorAId);
  const res = await errWait;
  assert.equal(res.event, 'error:unauthorized');
  assert.equal(patBSock.rooms.has(`doctor:${doctorAId}`), false);

  capturedRoomEmits.length = 0;
  capturedGlobalEmits.length = 0;

  // Hospital A bed update must NOT go to hospital_room or global io.emit
  const bedUpdateRes = await fetch(`${baseUrl}/api/v1/hospitals/beds/${bedAId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${hospitalAdminAToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: BedStatus.RESERVED, patientName: 'Confidential Patient A' }),
  });
  assert.equal(bedUpdateRes.status, 200);

  assert.equal(
    capturedRoomEmits.some((e) => e.room === 'hospital_room' && e.event === 'hospital:bed_updated'),
    false,
    'hospital:bed_updated must NOT broadcast to hospital_room'
  );
  assert.equal(
    capturedGlobalEmits.some((e) => e.event === 'hospital:bed_updated'),
    false,
    'hospital:bed_updated must NOT broadcast globally'
  );
  assert.ok(
    capturedRoomEmits.some((e) => e.room === `hospital:${hospitalAId}` && e.event === 'hospital:bed_updated'),
    'hospital:bed_updated must go only to hospital:${hospitalAId}'
  );

  // broadcastToHospital helper must also stay hospital-scoped
  capturedRoomEmits.length = 0;
  broadcastToHospital(hospitalAId, 'hospital:inbound_ambulance', { requestId: emergencyReqAId });
  assert.equal(
    capturedRoomEmits.some((e) => e.room === 'hospital_room'),
    false,
    'broadcastToHospital must never emit to hospital_room'
  );
  assert.ok(
    capturedRoomEmits.some((e) => e.room === `hospital:${hospitalAId}` && e.event === 'hospital:inbound_ambulance')
  );
});

test('8. Admin endpoints enforce SUPER_ADMIN and write immutable ActivityLog records', async () => {
  const nonAdminRes = await fetch(`${baseUrl}/api/v1/admin/medical-access-audit-logs`, {
    headers: { Authorization: `Bearer ${hospitalAdminAToken}` },
  });
  assert.equal(nonAdminRes.status, 403);

  const activeReadRes = await fetch(`${baseUrl}/api/v1/admin/emergencies/active`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(activeReadRes.status, 200);

  const medAuditRes = await fetch(`${baseUrl}/api/v1/admin/medical-access-audit-logs`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(medAuditRes.status, 200);

  const logs = await prisma.activityLog.findMany({ where: { adminId: superAdminId } });
  const actions = logs.map((l) => l.action);
  assert.ok(actions.includes('VIEW_ACTIVE_EMERGENCIES'));
  assert.ok(actions.includes('VIEW_MEDICAL_ACCESS_AUDIT_LOGS'));
});

test('9. Static verification of Supabase RLS SQL policies covers all models without permissive overrides', () => {
  const prismaDir = path.resolve(__dirname, '../prisma');
  const schemaText = fs.readFileSync(path.join(prismaDir, 'schema.prisma'), 'utf8');
  const modelNames = Array.from(schemaText.matchAll(/^model\s+(\w+)/gm)).map((m) => m[1]);

  const sqlFiles = ['supabase_auth_rls.sql', 'supabase_phase1_emergency_rls.sql', 'supabase_nagpur_directory_rls.sql', 'supabase_privacy_complete_rls.sql'];
  const combinedSql = sqlFiles.map((f) => fs.readFileSync(path.join(prismaDir, f), 'utf8')).join('\n');

  for (const model of modelNames) {
    assert.ok(
      combinedSql.includes(`ALTER TABLE "${model}" ENABLE ROW LEVEL SECURITY`),
      `Model "${model}" must have RLS enabled across Supabase SQL scripts`
    );
  }

  const completeSql = fs.readFileSync(path.join(prismaDir, 'supabase_privacy_complete_rls.sql'), 'utf8');
  assert.ok(completeSql.includes('DROP POLICY IF EXISTS live_ambulance_location_read ON "LiveAmbulanceLocation"'));
  assert.ok(completeSql.includes('DROP POLICY IF EXISTS hospital_bed_public_read ON "HospitalBed"'));
  assert.equal(completeSql.includes('auth.uid() IS NOT NULL OR auth.role()'), false);
});
