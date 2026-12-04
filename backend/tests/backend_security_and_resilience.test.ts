process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { Role, RequestStatus, DispatchAttemptStatus, VerificationState, AmbulanceType, BedStatus, WardType } from '@prisma/client';
import { sanitizeForLogging, maskPhoneNumber, maskEmail, redactSensitiveString } from '../src/utils/privacyRedactor';

let server: http.Server;
let baseUrl: string;

const JWT_SECRET = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';

function createToken(user: any) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name || 'Test User',
      hospitalId: user.hospitalId || undefined,
      operatorId: user.operatorId || undefined,
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

test.before(async () => {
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
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// ============================================================================
// 1. Supabase Authentication & JWT Verification
// ============================================================================
test('1.1. Missing Authorization header fails closed with HTTP 401', async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/me`);
  assert.strictEqual(res.status, 401);
  const data = await res.json() as any;
  assert.strictEqual(data.status, 'fail');
});

test('1.2. Forged or malformed JWT token is rejected with HTTP 401', async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: 'Bearer forged.token.payload' },
  });
  assert.strictEqual(res.status, 401);
});

test('1.3. Valid JWT authenticates user and resolves user identity correctly', async () => {
  const user = await prisma.user.create({
    data: {
      name: 'Rohan Sharma',
      email: `rohan.${Date.now()}@lifelink.org`,
      passwordHash: 'hashed_pw',
      role: Role.PATIENT,
      isEmailVerified: true,
    },
  });

  const token = createToken(user);
  const res = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.strictEqual(res.status, 200);
  const data = await res.json() as any;
  assert.strictEqual(data.status, 'success');
  assert.strictEqual(data.user.email, user.email);
});

test('1.4. Suspended user accounts are rejected with HTTP 403 during authentication', async () => {
  const suspendedUser = await prisma.user.create({
    data: {
      name: 'Suspended Driver',
      email: `suspended.${Date.now()}@lifelink.org`,
      passwordHash: 'hashed_pw',
      role: Role.DRIVER,
      isSuspended: true,
    },
  });

  const token = createToken(suspendedUser);
  const res = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.strictEqual(res.status, 403);
  const data = await res.json() as any;
  assert.strictEqual(data.status, 'fail');
  assert.match(data.message, /suspended/i);
});

// ============================================================================
// 2. Role-Based Access Control (RBAC) & Tenant Scoping
// ============================================================================
test('2.1. Patient role is forbidden from accessing administrative audit logs (HTTP 403)', async () => {
  const patient = await prisma.user.create({
    data: {
      name: 'Patient User',
      email: `patient.audit.${Date.now()}@lifelink.org`,
      passwordHash: 'hashed',
      role: Role.PATIENT,
    },
  });

  const token = createToken(patient);
  const res = await fetch(`${baseUrl}/api/v1/admin/audit-logs`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.strictEqual(res.status, 403);
});

test('2.2. Ambulance Driver cannot perform hospital capacity management (HTTP 403)', async () => {
  const driver = await prisma.user.create({
    data: {
      name: 'Ambulance Driver',
      email: `driver.${Date.now()}@lifelink.org`,
      passwordHash: 'hashed',
      role: Role.DRIVER,
    },
  });

  const token = createToken(driver);
  const res = await fetch(`${baseUrl}/api/v1/hospitals/beds`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ availableBeds: 5 }),
  });

  assert.strictEqual(res.status, 403);
});

// ============================================================================
// 3. Horizontal Privilege Protection
// ============================================================================
test('3.1. Patient B is forbidden from cancelling Patient A emergency request (HTTP 403)', async () => {
  const patientA = await prisma.user.create({
    data: {
      name: 'Patient A',
      email: `patientA.${Date.now()}@lifelink.org`,
      passwordHash: 'hashed',
      role: Role.PATIENT,
    },
  });

  const patientB = await prisma.user.create({
    data: {
      name: 'Patient B',
      email: `patientB.${Date.now()}@lifelink.org`,
      passwordHash: 'hashed',
      role: Role.PATIENT,
    },
  });

  const request = await prisma.emergencyRequest.create({
    data: {
      patientId: patientA.id,
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      pickupAddress: 'Dharampeth, Nagpur',
      status: RequestStatus.SEARCHING,
    },
  });

  const tokenB = createToken(patientB);
  const res = await fetch(`${baseUrl}/api/v1/sos/${request.id}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenB}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ reason: 'Malicious cancellation attempt' }),
  });

  assert.strictEqual(res.status, 403);
});

// ============================================================================
// 4. Structured Schema & Coordinate Validation
// ============================================================================
test('4.1. Invalid coordinates (>90 lat) in emergency SOS request are rejected with HTTP 400', async () => {
  const patient = await prisma.user.create({
    data: {
      name: 'SOS Patient',
      email: `patient.coords.${Date.now()}@lifelink.org`,
      passwordHash: 'hashed',
      role: Role.PATIENT,
    },
  });

  const token = createToken(patient);
  const res = await fetch(`${baseUrl}/api/v1/sos/request`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      pickupLat: 95.0, // Invalid: exceeds 90
      pickupLng: 79.0882,
    }),
  });

  assert.strictEqual(res.status, 400);
  const data = await res.json() as any;
  assert.strictEqual(data.code, 'INVALID_COORDINATES');
});

test('4.2. Invalid phone number in emergency contacts is rejected with HTTP 400', async () => {
  const patient = await prisma.user.create({
    data: {
      name: 'Contact Patient',
      email: `contact.pt.${Date.now()}@lifelink.org`,
      passwordHash: 'hashed',
      role: Role.PATIENT,
    },
  });

  const token = createToken(patient);
  const res = await fetch(`${baseUrl}/api/v1/emergency-contacts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'Uncle Suresh',
      phone: '12345', // Invalid: not a valid 10-digit Indian phone
      relation: 'Uncle',
    }),
  });

  assert.strictEqual(res.status, 400);
  const data = await res.json() as any;
  assert.strictEqual(data.code, 'INVALID_PHONE_NUMBER');
});

// ============================================================================
// 5. Atomic Emergency Request Assignment & Concurrency Safety
// ============================================================================
test('5.1. Atomic acceptance guarantees single driver assignment and prevents double-assignment', async () => {
  // Ensure default dev data is populated
  if (typeof (prisma as any).seedDefaultDevData === 'function') {
    (prisma as any).seedDefaultDevData();
  }

  const patient = await prisma.user.create({
    data: {
      name: 'Concurrent Patient',
      email: `concurrent.pt.${Date.now()}@lifelink.org`,
      passwordHash: 'pw',
      role: Role.PATIENT,
    },
  });

  const driver1 = await prisma.user.findUnique({ where: { id: 'user-driver-anil-dev' } }) as any;
  const ambulance1 = await prisma.ambulance.findUnique({ where: { id: 'amb-gmch-als-1' } }) as any;
  const driver2 = await prisma.user.findUnique({ where: { id: 'user-driver-vikram-dev' } }) as any;

  assert.ok(driver1, 'Seeded driver Anil should exist');
  assert.ok(ambulance1, 'Seeded ambulance GMCH should exist');
  assert.ok(driver2, 'Seeded driver Vikram should exist');

  // Ensure ambulance is available
  await prisma.ambulance.update({
    where: { id: ambulance1.id },
    data: { isAvailable: true },
  });

  const emergencyReq = await prisma.emergencyRequest.create({
    data: {
      patientId: patient.id,
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      pickupAddress: 'Sitabuldi, Nagpur',
      status: RequestStatus.OFFERED,
      requiredAmbulanceType: AmbulanceType.BASIC_LIFE_SUPPORT,
    },
  });

  // Create dispatch attempt for Driver 1
  const attempt1 = await prisma.dispatchAttempt.create({
    data: {
      requestId: emergencyReq.id,
      driverId: driver1.id,
      ambulanceId: ambulance1.id,
      distanceKm: 2.5,
      status: DispatchAttemptStatus.OFFERED,
      expiresAt: new Date(Date.now() + 60000),
    },
  });

  // Driver 1 accepts the offer
  const tokenDriver1 = createToken(driver1);
  const res1 = await fetch(`${baseUrl}/api/v1/sos/offers/${attempt1.id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenDriver1}` },
  });

  assert.strictEqual(res1.status, 200);
  const data1 = await res1.json() as any;
  assert.strictEqual(data1.isIdempotentReplay, false);
  assert.ok(data1.trip, 'Should return created trip');

  // Verify request is now ACCEPTED and ambulance marked unavailable
  const updatedReq = await prisma.emergencyRequest.findUnique({ where: { id: emergencyReq.id } });
  assert.strictEqual(updatedReq?.status, RequestStatus.ACCEPTED);
  assert.strictEqual(updatedReq?.driverId, driver1.id);

  const updatedAmb = await prisma.ambulance.findUnique({ where: { id: ambulance1.id } });
  assert.strictEqual(updatedAmb?.isAvailable, false);

  // Driver 2 tries to accept attempt1 (belonging to Driver 1) -> rejected with HTTP 403 (unauthorized driver)
  const tokenDriver2 = createToken(driver2);
  const res2 = await fetch(`${baseUrl}/api/v1/sos/offers/${attempt1.id}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenDriver2}` },
  });

  assert.strictEqual(res2.status, 403);
});

// ============================================================================
// 6. Centralized Error Handling & PII Scrubbing
// ============================================================================
test('6.1. Privacy redactor masks Indian phone numbers and Aadhaar numbers', () => {
  const rawText = 'Patient Rohit phone +919876543210 and Aadhaar 2345 6789 0123 has fever.';
  const redacted = redactSensitiveString(rawText);

  assert.ok(!redacted.includes('9876543210'), 'Phone number should be masked');
  assert.ok(!redacted.includes('2345 6789 0123'), 'Aadhaar number should be redacted');
  assert.match(redacted, /\+9198\*\*\*\*3210/);
  assert.match(redacted, /\[REDACTED_AADHAAR\]/);
});

test('6.2. Sensitive properties are scrubbed from serialized logging objects', () => {
  const sensitiveObj = {
    patientName: 'Priya',
    phone: '+919876543210',
    password: 'superSecretPassword123!',
    token: 'jwt.bearer.secret',
    allergies: 'Penicillin allergy severe',
  };

  const scrubbed = sanitizeForLogging(sensitiveObj);
  assert.strictEqual(scrubbed.password, '[REDACTED]');
  assert.strictEqual(scrubbed.token, '[REDACTED]');
  assert.strictEqual(scrubbed.allergies, '[REDACTED]');
  assert.match(scrubbed.phone, /\+9198\*\*\*\*3210/);
  assert.strictEqual(scrubbed.patientName, 'Priya');
});

test('6.3. 404 handler returns clean structured error without leaking internals', async () => {
  const res = await fetch(`${baseUrl}/api/v1/nonexistent-endpoint-route`);
  assert.strictEqual(res.status, 404);
  const data = await res.json() as any;
  assert.strictEqual(data.status, 'fail');
  assert.match(data.message, /Resource not found/);
});

// ============================================================================
// 7. Administrative Audit Logging
// ============================================================================
test('7.1. Verification decisions persist audit records in database', async () => {
  const admin = await prisma.user.create({
    data: {
      name: 'Verification Officer',
      email: `officer.${Date.now()}@lifelink.org`,
      passwordHash: 'hashed',
      role: Role.SUPER_ADMIN,
    },
  });

  const hospital = await prisma.hospital.create({
    data: {
      name: 'Audit Test Hospital',
      address: 'Central Nagpur',
      contactNumber: '+917122000000',
      lat: 21.1458,
      lng: 79.0882,
      adminUserId: admin.id,
      verificationState: VerificationState.PENDING_REVIEW,
    },
  });

  const token = createToken(admin);
  const res = await fetch(`${baseUrl}/api/v1/verification/review`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      entityType: 'HOSPITAL',
      entityId: hospital.id,
      status: 'VERIFIED',
      reviewMethod: 'DOCUMENT_INSPECTION_AUDIT',
      notes: 'NABH accreditation documents verified.',
    }),
  });

  assert.strictEqual(res.status, 200);
  const data = await res.json() as any;
  assert.ok(data.audit, 'Should return audit record');
  assert.strictEqual(data.audit.actorId, admin.id);
  assert.strictEqual(data.audit.newState, 'VERIFIED');
});
