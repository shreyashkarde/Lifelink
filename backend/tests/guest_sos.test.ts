process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { Role, AmbulanceType } from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { generateTokens } from '../src/services/tokenService';

let server: http.Server;
let baseUrl: string;

test.before(async () => {
  process.env.NODE_ENV = 'test';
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
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  try {
    await prisma.$disconnect();
  } catch {}
});

test('1. Guest SOS requires explicit location consent and valid coordinates', async () => {
  const noConsent = await fetch(`${baseUrl}/api/v1/sos/guest/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      locationConsent: false,
      pickupLat: 21.1458,
      pickupLng: 79.0882,
    }),
  });
  assert.equal(noConsent.status, 400);
  const noConsentData: any = await noConsent.json();
  assert.equal(noConsentData.code, 'LOCATION_CONSENT_REQUIRED');

  const statusNoCookie = await fetch(`${baseUrl}/api/v1/sos/guest/status`);
  assert.equal(statusNoCookie.status, 401);
});

test('2. Guest SOS saves in DB, sets HttpOnly cookie, dispatches to eligible driver, and stays isolated', async () => {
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

  // Seed an eligible non-demo driver + ambulance
  const opAdmin = await prisma.user.create({
    data: {
      name: 'Guest Test Fleet Admin',
      email: 'fleet.guest.test@lifelink.org',
      passwordHash: 'hashed',
      role: Role.OPERATOR_ADMIN,
      isActive: true,
    },
  });
  const op = await prisma.ambulanceOperator.create({
    data: {
      name: 'Nagpur Guest Test Fleet',
      tradeLicense: 'MH-31-GUEST-01',
      contactPhone: '+919822100099',
      email: 'fleet.guest.test@lifelink.org',
      city: 'Nagpur',
      state: 'Maharashtra',
      address: 'Nagpur',
      verificationState: 'VERIFIED',
      adminUserId: opAdmin.id,
      isDemo: false,
    },
  });
  const driver = await prisma.user.create({
    data: {
      name: 'Guest Test Driver',
      email: 'driver.guest.test@lifelink.org',
      passwordHash: 'hashed',
      role: Role.DRIVER,
      phone: '+919822100088',
      operatorId: op.id,
      isActive: true,
      isSuspended: false,
    },
  });
  const driverProfile = await prisma.driverProfile.create({
    data: {
      userId: driver.id,
      operatorId: op.id,
      licenseNumber: 'MH31-2026-9999',
      licenseExpiry: new Date('2028-12-31T00:00:00.000Z'),
      verificationState: 'VERIFIED',
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
      isDemo: false,
    },
  });
  const ambulance = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-GT-9999',
      ambulanceType: AmbulanceType.BASIC_LIFE_SUPPORT,
      operatorId: op.id,
      driverId: driver.id,
      isAvailable: true,
      currentLat: 21.146,
      currentLng: 79.0885,
      lastUpdated: new Date(),
      verificationState: 'VERIFIED',
      verificationStatus: 'APPROVED',
      maintenanceStatus: 'OPERATIONAL',
      isDemo: false,
    },
  });
  await prisma.driverVehicleAssignment.create({
    data: {
      driverId: driverProfile.id,
      ambulanceId: ambulance.id,
      isCurrent: true,
    },
  });
  const driverToken = generateTokens({
    id: driver.id,
    email: driver.email,
    role: Role.DRIVER,
    name: driver.name,
  }).accessToken;

  // 1. Submit Guest SOS (even if client tries to pass isDemo: true, server forces isDemo: false)
  const guestRes = await fetch(`${baseUrl}/api/v1/sos/guest/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      locationConsent: true,
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      pickupAddress: 'Sitabuldi, Nagpur',
      category: 'GENERAL',
      contactName: 'Walk-in Caller',
      contactPhone: '+919876543210',
      isDemo: true,
    }),
  });
  assert.equal(guestRes.status, 201);
  const setCookie = guestRes.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes('lifelink_guest_sos='), 'Expected HttpOnly guest cookie');
  assert.ok(setCookie.toLowerCase().includes('httponly'), 'Guest cookie must be HttpOnly');
  assert.ok(setCookie.toLowerCase().includes('samesite=lax'), 'Guest cookie must be SameSite=Lax');

  const guestCookiePair = setCookie.split(';')[0];
  const guestData: any = await guestRes.json();
  assert.equal(guestData.request.isGuest, true);
  assert.ok(!JSON.stringify(guestData).includes('guestTokenHash'), 'Never leak token hash');

  // Verify no PatientProfile was created for the guest relay user
  const relayUser = await prisma.user.findUnique({ where: { email: 'guest.dispatch@lifelink.system' } });
  assert.ok(relayUser);
  assert.equal(relayUser.isActive, false);
  const relayProfile = await prisma.patientProfile.findUnique({ where: { userId: relayUser.id } });
  assert.equal(relayProfile, null);

  // 2. Guest cookie cannot access authenticated endpoints (/api/v1/sos/:id or /api/v1/requests)
  const authSosRes = await fetch(`${baseUrl}/api/v1/sos/${guestData.request.id}`, {
    headers: { Cookie: guestCookiePair },
  });
  assert.equal(authSosRes.status, 401);

  // 3. Eligible Driver receives offer and accepts it
  const dashRes = await fetch(`${baseUrl}/api/v1/sos/driver/dashboard`, {
    headers: { Authorization: `Bearer ${driverToken}` },
  });
  assert.equal(dashRes.status, 200);
  const dashData: any = await dashRes.json();
  const offer = dashData.pendingOffers.find((o: any) => o.requestId === guestData.request.id);
  assert.ok(offer, 'Eligible driver should receive guest SOS offer');
  assert.equal(offer.isDemo, false);

  const acceptRes = await fetch(`${baseUrl}/api/v1/sos/offers/${offer.id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driverToken}` },
  });
  assert.equal(acceptRes.status, 200);

  // 4. Guest checks /api/v1/sos/guest/status with their HttpOnly cookie and sees ACCEPTED
  const statusRes = await fetch(`${baseUrl}/api/v1/sos/guest/status`, {
    headers: { Cookie: guestCookiePair },
  });
  assert.equal(statusRes.status, 200);
  const statusData: any = await statusRes.json();
  assert.equal(statusData.request.id, guestData.request.id);
  assert.equal(statusData.request.status, 'ACCEPTED');
  assert.equal(statusData.request.driver.name, 'Guest Test Driver');

  // 5. Forged cookie is rejected
  const forgedRes = await fetch(`${baseUrl}/api/v1/sos/guest/status`, {
    headers: { Cookie: `lifelink_guest_sos=${guestData.request.id}.${'a'.repeat(64)}` },
  });
  assert.equal(forgedRes.status, 401);
});
