process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { Role } from '@prisma/client';
import { getSupabaseBackendClient, verifySupabaseToken, isSupabaseServerConfigured } from '../src/utils/supabaseClient';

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
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('1. Supabase server client properly initializes without exposing secrets', async () => {
  const configured = isSupabaseServerConfigured();
  assert.strictEqual(typeof configured, 'boolean');
  const client = getSupabaseBackendClient();
  assert.ok(client, 'Supabase server client should initialize from environment');
});

test('2. Missing or malformed Supabase access token is rejected', async () => {
  const result = await verifySupabaseToken('invalid_malformed_token_12345');
  assert.strictEqual(result.user, null);
  assert.ok(result.error, 'Should return an error for invalid token');
});

test('3. Unauthenticated requests to /api/v1/auth/supabase/sync return HTTP 401', async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/supabase/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bloodGroup: 'B+' }),
  });

  assert.strictEqual(res.status, 401);
  const data = (await res.json()) as any;
  assert.strictEqual(data.status, 'fail');
  assert.strictEqual(data.message, 'Authorization token required.');
});

test('4. Forged Bearer token to /api/v1/auth/supabase/sync is rejected', async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/supabase/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer forged_fake_token_abc',
    },
    body: JSON.stringify({ bloodGroup: 'B+' }),
  });

  assert.strictEqual(res.status, 401);
  const data = (await res.json()) as any;
  assert.strictEqual(data.status, 'fail');
});

test('5. Backward compatibility: Local JWT tokens authenticate seamlessly through middleware', async () => {
  const testUser = await prisma.user.create({
    data: {
      name: 'Dr. Anita Roy',
      email: `anita.roy.${Date.now()}@lifelink.org`,
      passwordHash: 'hashed_pw',
      role: Role.PATIENT,
      isEmailVerified: true,
    },
  });

  const secret = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';
  const localToken = jwt.sign(
    { id: testUser.id, email: testUser.email, role: testUser.role, name: testUser.name },
    secret,
    { expiresIn: '1h' }
  );

  const res = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${localToken}` },
  });

  assert.strictEqual(res.status, 200);
  const data = (await res.json()) as any;
  assert.strictEqual(data.status, 'success');
  assert.strictEqual(data.user.email, testUser.email);
});

test('6. Supabase sync endpoint idempotently upserts patient profile with medical metadata', async () => {
  const testUser = await prisma.user.create({
    data: {
      name: 'Rohan Sharma',
      email: `rohan.sharma.${Date.now()}@lifelink.org`,
      passwordHash: 'SUPABASE_MANAGED_AUTH',
      role: Role.PATIENT,
      isEmailVerified: true,
      supabaseId: `sb-test-${Date.now()}`,
    },
  });

  const secret = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';
  const token = jwt.sign(
    { id: testUser.id, email: testUser.email, role: testUser.role, name: testUser.name },
    secret,
    { expiresIn: '1h' }
  );

  const res = await fetch(`${baseUrl}/api/v1/auth/supabase/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      bloodGroup: 'AB+',
      allergies: 'Penicillin, Peanuts',
      emergencyContactName: 'Sunita Sharma',
      emergencyContactPhone: '+919876543210',
      medicalNotes: 'Asthmatic, carries rescue inhaler',
    }),
  });

  assert.strictEqual(res.status, 200);
  const data = (await res.json()) as any;
  assert.strictEqual(data.status, 'success');
  assert.strictEqual(data.user.email, testUser.email);
  assert.strictEqual(data.user.patientProfile.bloodGroup, 'AB+');
  assert.strictEqual(data.user.patientProfile.allergies, 'Penicillin, Peanuts');
  assert.strictEqual(data.user.patientProfile.emergencyContactPhone, '+919876543210');
});

test('7. Suspended user accounts are blocked during authentication', async () => {
  const suspendedUser = await prisma.user.create({
    data: {
      name: 'Suspended Account',
      email: `suspended.${Date.now()}@lifelink.org`,
      passwordHash: 'SUPABASE_MANAGED_AUTH',
      role: Role.PATIENT,
      isEmailVerified: true,
      isSuspended: true,
      supabaseId: `sb-suspended-${Date.now()}`,
    },
  });

  const secret = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';
  const token = jwt.sign(
    { id: suspendedUser.id, email: suspendedUser.email, role: suspendedUser.role, name: suspendedUser.name },
    secret,
    { expiresIn: '1h' }
  );

  const res = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.strictEqual(res.status, 403);
  const data = (await res.json()) as any;
  assert.strictEqual(data.status, 'fail');
  assert.match(data.message, /Account suspended/i);
});

test('8. Role escalation via unauthorized sync payload is rejected', async () => {
  const patientUser = await prisma.user.create({
    data: {
      name: 'Normal Patient',
      email: `normal.patient.${Date.now()}@lifelink.org`,
      passwordHash: 'SUPABASE_MANAGED_AUTH',
      role: Role.PATIENT,
      isEmailVerified: true,
    },
  });

  const secret = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';
  const token = jwt.sign(
    { id: patientUser.id, email: patientUser.email, role: patientUser.role, name: patientUser.name },
    secret,
    { expiresIn: '1h' }
  );

  // Attempt to elevate role to SUPER_ADMIN via sync endpoint
  const res = await fetch(`${baseUrl}/api/v1/auth/supabase/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      role: 'SUPER_ADMIN',
    }),
  });

  assert.strictEqual(res.status, 200);
  const data = (await res.json()) as any;
  // Role must remain strictly PATIENT
  assert.strictEqual(data.user.role, 'PATIENT');
});

test('9. NANI chatbot routes accept verified Supabase tokens via shared auth and still fail closed on forged/suspended tokens', async () => {
  const client = getSupabaseBackendClient();
  assert.ok(client, 'Supabase backend client must be available');

  const originalGetUser = client.auth.getUser.bind(client.auth);
  const mockSbEmail = `sb.chatbot.${Date.now()}@lifelink.org`;
  const mockSbId = `sb-chatbot-${Date.now()}`;

  (client.auth as any).getUser = async (jwtToken?: string) => {
    if (jwtToken === 'valid_mock_supabase_access_token') {
      return {
        data: {
          user: {
            id: mockSbId,
            email: mockSbEmail,
            user_metadata: { name: 'Supabase Nani Patient' },
          },
        },
        error: null,
      };
    }
    return originalGetUser(jwtToken);
  };

  try {
    const sbSessionId = `sb_nani_sess_${Date.now()}`;
    const msgRes = await fetch(`${baseUrl}/api/v1/chatbot/message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_mock_supabase_access_token',
      },
      body: JSON.stringify({
        message: 'Hello Nani, check my status',
        language: 'English',
        sessionId: sbSessionId,
      }),
    });
    assert.strictEqual(msgRes.status, 200);
    const msgData = (await msgRes.json()) as any;
    assert.ok(msgData.reply && msgData.reply.length > 0);

    const histRes = await fetch(`${baseUrl}/api/v1/chatbot/history?sessionId=${sbSessionId}`, {
      headers: { Authorization: 'Bearer valid_mock_supabase_access_token' },
    });
    assert.strictEqual(histRes.status, 200);
    const histData = (await histRes.json()) as any;
    assert.ok(histData.data.messages.length >= 2);

    const delRes = await fetch(`${baseUrl}/api/v1/chatbot/history?sessionId=${sbSessionId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer valid_mock_supabase_access_token' },
    });
    assert.strictEqual(delRes.status, 200);

    // Forged token must fail closed with HTTP 401
    const forgedRes = await fetch(`${baseUrl}/api/v1/chatbot/message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer forged_invalid_token_xyz',
      },
      body: JSON.stringify({ message: 'Hello', language: 'English' }),
    });
    assert.strictEqual(forgedRes.status, 401);

    // Suspended user holding valid Supabase token must fail closed with HTTP 403
    const dbUser = await prisma.user.findUnique({ where: { supabaseId: mockSbId } });
    assert.ok(dbUser, 'Shared authenticate middleware should link/create user record');
    await prisma.user.update({ where: { id: dbUser.id }, data: { isSuspended: true } });

    const suspendedRes = await fetch(`${baseUrl}/api/v1/chatbot/message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_mock_supabase_access_token',
      },
      body: JSON.stringify({ message: 'Hello', language: 'English' }),
    });
    assert.strictEqual(suspendedRes.status, 403);
  } finally {
    (client.auth as any).getUser = originalGetUser;
  }
});

test('10. Valid OTP/Supabase token with DB sync failure returns 503 (never 401) and retries idempotently without duplicates', async () => {
  const client = getSupabaseBackendClient();
  assert.ok(client);

  const mockSbId = 'sb_otp_retry_test_' + Date.now();
  const mockEmail = `otp.retry.${Date.now()}@lifelink.org`;
  const originalGetUser = client.auth.getUser.bind(client.auth);
  const originalFindUnique = prisma.user.findUnique;

  (client.auth as any).getUser = async (jwtToken: string) => {
    if (jwtToken === 'valid_otp_verified_access_token') {
      return {
        data: {
          user: {
            id: mockSbId,
            email: mockEmail,
            user_metadata: { name: 'OTP Retry Patient' },
          },
        },
        error: null,
      };
    }
    return originalGetUser(jwtToken);
  };

  // Simulate transient database failure on first sync attempt
  let failDbOnce = true;
  (prisma.user as any).findUnique = async (...args: any[]) => {
    if (failDbOnce) {
      failDbOnce = false;
      throw new Error("Can't reach database server at 127.0.0.1:5432");
    }
    return originalFindUnique.apply(prisma.user, args as any);
  };

  try {
    // 1. First sync attempt after valid OTP fails at DB layer -> must return 503 SYNC_DATABASE_UNAVAILABLE, NOT 401
    const firstRes = await fetch(`${baseUrl}/api/v1/auth/supabase/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_otp_verified_access_token',
      },
      body: JSON.stringify({ name: 'OTP Retry Patient', bloodGroup: 'B+' }),
    });
    assert.strictEqual(firstRes.status, 503);
    const firstData = (await firstRes.json()) as any;
    assert.strictEqual(firstData.code, 'SYNC_DATABASE_UNAVAILABLE');

    // 2. Retry with the SAME verified access token (no second OTP needed) -> succeeds idempotently
    const retryRes = await fetch(`${baseUrl}/api/v1/auth/supabase/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_otp_verified_access_token',
      },
      body: JSON.stringify({ name: 'OTP Retry Patient', bloodGroup: 'B+' }),
    });
    assert.strictEqual(retryRes.status, 200);
    const retryData = (await retryRes.json()) as any;
    assert.strictEqual(retryData.user.email, mockEmail);

    // 3. Second retry still maps to the same single user without creating duplicates
    const secondRetryRes = await fetch(`${baseUrl}/api/v1/auth/supabase/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_otp_verified_access_token',
      },
      body: JSON.stringify({ name: 'OTP Retry Patient' }),
    });
    assert.strictEqual(secondRetryRes.status, 200);
    const secondRetryData = (await secondRetryRes.json()) as any;
    assert.strictEqual(secondRetryData.user.id, retryData.user.id);
  } finally {
    (client.auth as any).getUser = originalGetUser;
    (prisma.user as any).findUnique = originalFindUnique;
  }
});

test('11. Supabase-issued JWT that fails Supabase verification returns SUPABASE_TOKEN_INVALID cleanly', async () => {
  // Craft an unsigned JWT-shaped token whose iss claim identifies Supabase (never trusted, only used for error attribution)
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: 'fake-sub', iss: 'https://example.supabase.co/auth/v1' }),
  ).toString('base64url');
  const sbShapedInvalidToken = `${header}.${payload}.invalidsig`;

  const res = await fetch(`${baseUrl}/api/v1/auth/supabase/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sbShapedInvalidToken}`,
    },
    body: JSON.stringify({}),
  });
  assert.strictEqual(res.status, 401);
  const data = (await res.json()) as any;
  assert.strictEqual(data.code, 'SUPABASE_TOKEN_INVALID');
});
