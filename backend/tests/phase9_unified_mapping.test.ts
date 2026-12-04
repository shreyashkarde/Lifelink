process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma from '../src/db';
import { Role, AmbulanceType } from '@prisma/client';
import {
  isValidCoordinate,
  calculateHaversineDistanceKm,
  getDirections,
} from '../src/services/routingService';

let server: http.Server;
let baseUrl: string;
const JWT_SECRET = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';

function createToken(payload: { id: string; email: string; role: string; name?: string }) {
  return jwt.sign(
    { id: payload.id, email: payload.email, role: payload.role, name: payload.name || 'Test User' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

const adminToken = createToken({
  id: 'usr_phase9_admin',
  email: 'admin.phase9@lifelink.org',
  role: Role.SUPER_ADMIN,
  name: 'Mapping Admin',
});

const driverToken = createToken({
  id: 'usr_phase9_driver',
  email: 'driver.phase9@lifelink.org',
  role: Role.DRIVER,
  name: 'Ramesh Pawar',
});

async function apiReq(urlPath: string, options: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let body: any = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Keep raw string if non-JSON
  }
  return { status: res.status, headers: res.headers, body };
}

test.before(async () => {
  if (typeof (prisma as any).seedDefaultDevData === 'function') {
    await (prisma as any).seedDefaultDevData();
  }

  // Ensure test users
  const ensureUser = async (u: any) => {
    const existing = await prisma.user.findUnique({ where: { id: u.id } });
    if (!existing) {
      await prisma.user.create({ data: u });
    }
  };

  await ensureUser({
    id: 'usr_phase9_admin',
    email: 'admin.phase9@lifelink.org',
    name: 'Mapping Admin',
    role: Role.SUPER_ADMIN,
    phone: '+919822900001',
    passwordHash: 'seeded',
    isActive: true,
    isSuspended: false,
  });

  await ensureUser({
    id: 'usr_phase9_driver',
    email: 'driver.phase9@lifelink.org',
    name: 'Ramesh Pawar',
    role: Role.DRIVER,
    phone: '+919822900002',
    passwordHash: 'seeded',
    isActive: true,
    isSuspended: false,
  });

  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as any;
      baseUrl = `http://127.0.0.1:${address.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('1. Authoritative Coordinate Validation & Spatial Mathematics', async (t) => {
  await t.test('1.1 isValidCoordinate rejects non-numeric or out-of-range coordinates', () => {
    assert.equal(isValidCoordinate(null, null), false);
    assert.equal(isValidCoordinate(undefined, 79.0882), false);
    assert.equal(isValidCoordinate(NaN, 79.0882), false);
    assert.equal(isValidCoordinate(95.0, 79.0882), false, 'Lat > 90 must fail');
    assert.equal(isValidCoordinate(-91.0, 79.0882), false, 'Lat < -90 must fail');
    assert.equal(isValidCoordinate(21.1458, 185.0), false, 'Lng > 180 must fail');
    assert.equal(isValidCoordinate(21.1458, -190.0), false, 'Lng < -180 must fail');
    assert.equal(isValidCoordinate(0, 0), false, 'Null Island (0,0) must fail');
  });

  await t.test('1.2 isValidCoordinate accepts legitimate geographic locations', () => {
    assert.equal(isValidCoordinate(21.1458, 79.0882), true, 'Nagpur Sitabuldi');
    assert.equal(isValidCoordinate(21.1275, 79.0988), true, 'GMCH Nagpur');
    assert.equal(isValidCoordinate(21.2312, 79.1983), true, 'Kamptee Rural Taluka');
    assert.equal(isValidCoordinate(20.9128, 78.6015), true, 'Umred Taluka');
  });

  await t.test('1.3 calculateHaversineDistanceKm calculates accurate terrestrial distances', () => {
    const sitabuldi = { lat: 21.1458, lng: 79.0882 };
    const gmch = { lat: 21.1275, lng: 79.0988 };

    const distance = calculateHaversineDistanceKm(sitabuldi.lat, sitabuldi.lng, gmch.lat, gmch.lng);
    assert.ok(distance > 2.0 && distance < 2.5, `Expected ~2.3km between Sitabuldi and GMCH, got ${distance}`);

    const selfDistance = calculateHaversineDistanceKm(sitabuldi.lat, sitabuldi.lng, sitabuldi.lat, sitabuldi.lng);
    assert.equal(selfDistance, 0, 'Distance to self must be 0');
  });
});

test('2. Backend Routing Service & Failover Invariants', async (t) => {
  await t.test('2.1 Straight-line fallback sets durationMins to null (no fabricated ETAs)', async () => {
    const sitabuldi = { lat: 21.1458, lng: 79.0882 };
    const gmch = { lat: 21.1275, lng: 79.0988 };

    // Request directions - whether OSRM succeeds or falls back to straight-line, invariants must hold
    const result = await getDirections(sitabuldi.lat, sitabuldi.lng, gmch.lat, gmch.lng);

    const distNum = parseFloat(result.distanceKm);
    assert.ok(distNum > 0, 'Distance must be positive');
    assert.ok(Array.isArray(result.coordinates), 'Coordinates must be an array of [lat, lng]');
    assert.ok(result.coordinates.length >= 2, 'Must have at least origin and destination points');

    if (result.isStraightLine) {
      assert.equal(result.durationMins, null, 'Straight-line fallback MUST NOT invent driving duration');
      assert.ok(result.disclaimer?.includes('Road routing service is currently unavailable'), 'Disclaimer must indicate honest straight-line');
    } else {
      assert.ok(typeof result.durationMins === 'number' && result.durationMins > 0, 'OSRM route has real duration');
    }
  });
});

test('3. Unified Routing REST API Endpoints', async (t) => {
  await t.test('3.1 GET /api/v1/routing/health returns routing engine status', async () => {
    const res = await apiReq('/api/v1/routing/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.ok(res.body.provider.includes('OSRM'));
  });

  await t.test('3.2 GET /api/v1/routing/directions validates required query params', async () => {
    const missingRes = await apiReq('/api/v1/routing/directions?startLat=21.1458');
    assert.equal(missingRes.status, 400);
    assert.equal(missingRes.body.status, 'fail');

    const invalidRes = await apiReq('/api/v1/routing/directions?startLat=21.1458&startLng=79.0882&endLat=0&endLng=0');
    assert.equal(invalidRes.status, 400);
    assert.ok(invalidRes.body.message.includes('Latitude must be between'));
  });

  await t.test('3.3 GET /api/v1/routing/directions returns route for valid coordinates', async () => {
    const res = await apiReq(
      '/api/v1/routing/directions?startLat=21.1458&startLng=79.0882&endLat=21.1275&endLng=79.0988'
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'success');
    assert.ok(parseFloat(res.body.data.distanceKm) > 0);
    assert.ok(Array.isArray(res.body.data.coordinates));
    assert.equal(typeof res.body.data.isStraightLine, 'boolean');
  });

  await t.test('3.4 POST /api/v1/routing/distance-matrix computes multi-target distances', async () => {
    const res = await apiReq('/api/v1/routing/distance-matrix', {
      method: 'POST',
      body: JSON.stringify({
        origin: { lat: 21.1458, lng: 79.0882 },
        destinations: [
          { id: 'hosp1', lat: 21.1275, lng: 79.0988 },
          { id: 'hosp2', lat: 21.1500, lng: 79.0800 },
          { id: 'hosp_invalid', lat: 0, lng: 0 },
        ],
      }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'success');
    assert.equal(res.body.results.length, 3);
    assert.equal(res.body.results[0].id, 'hosp1');
    assert.equal(res.body.results[0].valid, true);
    assert.ok(res.body.results[0].distanceKm > 2.0 && res.body.results[0].distanceKm < 3.0);
    assert.equal(res.body.results[2].valid, false);
    assert.equal(res.body.results[2].error, 'INVALID_COORDINATES');
  });
});

test('4. Ambulance Telemetry: Registered vs Live GPS Connected Fleet Distinction', async (t) => {
  let createdAmbulanceId: string;
  const uniquePlate = 'MH-31-MAP-' + Date.now().toString().slice(-6) + '-' + Math.floor(100 + Math.random() * 900);

  await t.test('4.1 Ambulance registered without active live GPS is classified as not GPS-connected', async () => {
    // Create an ambulance without an active driver session
    const createRes = await apiReq('/api/v1/ambulances/register', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        vehicleNumber: uniquePlate,
        ambulanceType: AmbulanceType.BASIC_LIFE_SUPPORT,
        currentLat: 21.1458,
        currentLng: 79.0882,
      }),
    });

    assert.equal(createRes.status, 201);
    createdAmbulanceId = createRes.body.ambulance.id;
    assert.ok(createdAmbulanceId, 'Ambulance ID must be returned on creation');

    // Fetch ambulances list with admin token
    const listRes = await apiReq('/api/v1/ambulances', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(listRes.status, 200);

    const vehicle = (listRes.body.fleet || listRes.body.data).find((a: any) => a.id === createdAmbulanceId);
    assert.ok(vehicle, 'Ambulance should be returned in listing');

    // Invariant: Without an active, on-duty driver reporting fresh GPS, isGpsConnected MUST be false
    assert.equal(vehicle.lastKnownLocation.isGpsConnected, false, 'Ambulance without active driver is NOT GPS-connected');
    assert.ok(
      vehicle.lastKnownLocation.gpsStatus === 'BASE_STATION_LOCATION' || vehicle.lastKnownLocation.gpsStatus === 'NO_GPS_FIX',
      `Expected base station or no GPS fix status, got ${vehicle.lastKnownLocation.gpsStatus}`
    );
  });

  await t.test('4.2 Ambulance assigned to an on-duty driver with recent GPS is classified as LIVE_GPS_CONNECTED', async () => {
    // Update driver to ensure active and not suspended
    await prisma.user.update({
      where: { id: 'usr_phase9_driver' },
      data: {
        isActive: true,
        isSuspended: false,
      },
    });

    // Update ambulance driver assignment and timestamp
    await prisma.ambulance.update({
      where: { id: createdAmbulanceId },
      data: {
        driverId: 'usr_phase9_driver',
        currentLat: 21.1460,
        currentLng: 79.0890,
        lastUpdated: new Date(),
      },
    });

    const listRes = await apiReq('/api/v1/ambulances', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(listRes.status, 200);

    const vehicle = (listRes.body.fleet || listRes.body.data).find((a: any) => a.id === createdAmbulanceId);
    assert.ok(vehicle);
    assert.equal(vehicle.lastKnownLocation.isGpsConnected, true, 'Active on-duty driver makes vehicle live GPS-connected');
    assert.equal(vehicle.lastKnownLocation.gpsStatus, 'LIVE_GPS_CONNECTED');
    assert.equal(typeof vehicle.lastKnownLocation.freshnessSeconds, 'number');
    assert.ok(vehicle.lastKnownLocation.freshnessSeconds < 60, 'Location freshness should be recent');
  });
});

test('5. Anti-Fabrication & Location Data Integrity Audit', async (t) => {
  await t.test('5.1 No coordinate jitter (Math.random) used during registration approval', async () => {
    // Verify that admin registration approval uses exact submitted coordinates
    const testRegId = 'reg_map_audit_' + Date.now();
    await (prisma as any).hospitalRegistration.create({
      data: {
        id: testRegId,
        hospitalName: 'Audit Verified Hospital Nagpur',
        address: 'Wardha Road, Nagpur',
        contactNumber: '+917122550000',
        email: `${testRegId}@lifelink.org`,
        passwordHash: '$2b$10$hashed_test_password_for_audit',
        services: 'General Medicine, Emergency',
        status: 'PENDING',
        lat: 21.1122,
        lng: 79.0555,
      },
    });

    const approveRes = await apiReq(`/api/v1/admin/hospital-registrations/${testRegId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    assert.equal(approveRes.status, 200);
    assert.ok(approveRes.body.hospital, 'Approved hospital must be returned in response');
    assert.equal(approveRes.body.hospital.lat, 21.1122, 'Latitude must match exactly with ZERO jitter');
    assert.equal(approveRes.body.hospital.lng, 79.0555, 'Longitude must match exactly with ZERO jitter');
  });
});
