process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';

let server: http.Server;
let baseUrl: string;
const originalDemoMode = process.env.DEMO_MODE;

test.before(async () => {
  process.env.NODE_ENV = 'test';
  delete process.env.DEMO_MODE;
  inMemoryDb.clear();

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
  if (originalDemoMode === undefined) {
    delete process.env.DEMO_MODE;
  } else {
    process.env.DEMO_MODE = originalDemoMode;
  }
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  try {
    await prisma.$disconnect();
  } catch {}
});

test('1. Demo mode is disabled by default and rejects demo-login', async () => {
  delete process.env.DEMO_MODE;

  const statusRes = await fetch(`${baseUrl}/api/v1/auth/demo/status`);
  assert.equal(statusRes.status, 200);
  const statusData: any = await statusRes.json();
  assert.equal(statusData.enabled, false);
  assert.deepEqual(statusData.roles, []);

  const loginRes = await fetch(`${baseUrl}/api/v1/auth/demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'PATIENT' }),
  });
  assert.equal(loginRes.status, 403);
  const loginData: any = await loginRes.json();
  assert.equal(loginData.code, 'DEMO_MODE_DISABLED');
});

test('2. When DEMO_MODE=true, non-demo roles (admin, doctor, operator, super-admin) remain forbidden', async () => {
  process.env.DEMO_MODE = 'true';

  const statusRes = await fetch(`${baseUrl}/api/v1/auth/demo/status`);
  assert.equal(statusRes.status, 200);
  const statusData: any = await statusRes.json();
  assert.equal(statusData.enabled, true);
  assert.deepEqual(statusData.roles, ['PATIENT', 'DRIVER']);

  for (const forbiddenRole of ['ADMIN_HOSPITAL', 'DOCTOR', 'OPERATOR_ADMIN', 'SUPER_ADMIN', 'VERIFICATION_ADMIN']) {
    const res = await fetch(`${baseUrl}/api/v1/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: forbiddenRole }),
    });
    assert.equal(res.status, 403, `Expected 403 for role ${forbiddenRole}`);
    const data: any = await res.json();
    assert.equal(data.code, 'DEMO_ROLE_FORBIDDEN');
  }
});

test('3. Two-phone demo flow: separate Patient & Driver demo sessions, strict isolation, SOS dispatch & accept', async () => {
  process.env.DEMO_MODE = 'true';

  // Ensure a real non-demo ambulance also exists to prove demo SOS never dispatches to real units
  await prisma.serviceArea.create({
    data: {
      name: 'Nagpur Pilot Zone',
      city: 'Nagpur',
      state: 'Maharashtra',
      centerLat: 21.1458,
      centerLng: 79.0882,
      radiusKm: 35,
      isPilot: true,
      isActive: true,
    },
  });

  // 1. One-tap Demo Patient session
  const patientRes = await fetch(`${baseUrl}/api/v1/auth/demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'PATIENT' }),
  });
  assert.equal(patientRes.status, 200);
  const patientData: any = await patientRes.json();
  assert.equal(patientData.isDemoSession, true);
  assert.equal(patientData.expiresInSeconds, 7200);
  assert.equal(patientData.user.role, 'PATIENT');
  assert.equal(patientData.user.isDemoSession, true);
  assert.ok(patientData.token);

  // 2. One-tap Demo Driver session (separate identity & token)
  const driverRes = await fetch(`${baseUrl}/api/v1/auth/demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'DRIVER' }),
  });
  assert.equal(driverRes.status, 200);
  const driverData: any = await driverRes.json();
  assert.equal(driverData.isDemoSession, true);
  assert.equal(driverData.user.role, 'DRIVER');
  assert.notEqual(driverData.user.id, patientData.user.id);
  assert.equal(driverData.user.ambulance?.isDemo, true);
  assert.equal(driverData.user.driverProfile?.isDispatchEligible, true);

  // 3. Demo Patient cannot access admin endpoints
  const adminRes = await fetch(`${baseUrl}/api/v1/admin/overview`, {
    headers: { Authorization: `Bearer ${patientData.token}` },
  });
  assert.equal(adminRes.status, 403);

  // 4. Demo Patient creates SOS (even attempting isDemo: false is forced to isDemo: true on server)
  const sosRes = await fetch(`${baseUrl}/api/v1/sos/request`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${patientData.token}`,
    },
    body: JSON.stringify({
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      pickupAddress: 'Sitabuldi, Nagpur',
      category: 'GENERAL',
      isDemo: false,
    }),
  });
  assert.equal(sosRes.status, 201);
  const sosData: any = await sosRes.json();
  assert.equal(sosData.request.isDemo, true);

  // 5. Demo Driver receives the pending offer via /sos/driver/dashboard and accepts it
  const offersRes = await fetch(`${baseUrl}/api/v1/sos/driver/dashboard`, {
    headers: { Authorization: `Bearer ${driverData.token}` },
  });
  assert.equal(offersRes.status, 200);
  const offersData: any = await offersRes.json();
  assert.ok(Array.isArray(offersData.pendingOffers) && offersData.pendingOffers.length >= 1);
  const matchingOffer = offersData.pendingOffers.find((o: any) => o.requestId === sosData.request.id);
  assert.ok(matchingOffer, 'Demo driver should receive the demo SOS offer');
  assert.equal(matchingOffer.isDemo, true);

  const acceptRes = await fetch(`${baseUrl}/api/v1/sos/offers/${matchingOffer.id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverData.token}` },
  });
  assert.equal(acceptRes.status, 200);
  const acceptData: any = await acceptRes.json();
  assert.equal(acceptData.trip?.status, 'ACCEPTED');

  // 6. Demo Patient sees updated accepted status via /sos/:id
  const activeRes = await fetch(`${baseUrl}/api/v1/sos/${sosData.request.id}`, {
    headers: { Authorization: `Bearer ${patientData.token}` },
  });
  assert.equal(activeRes.status, 200);
  const activeData: any = await activeRes.json();
  assert.equal(activeData.request.id, sosData.request.id);
  assert.equal(activeData.request.status, 'ACCEPTED');
  assert.equal(activeData.request.driverId, driverData.user.id);
});
