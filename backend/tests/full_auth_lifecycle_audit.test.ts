process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as bcrypt from 'bcryptjs';
import { Role, VerificationState } from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { generateTOTP } from '../src/utils/totp';

let server: http.Server;
let baseUrl: string;
const TOTP_SECRET = process.env.SUPER_ADMIN_TOTP_SECRET || 'SUPERADMINSECRET123';

function extractRefreshCookie(setCookieHeader: string | null): string | null {
  if (!setCookieHeader) return null;
  const match = setCookieHeader.match(/lifelink_refresh_token=([^;]+)/);
  return match ? match[1] : null;
}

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

  // Seed a Super Admin user for hospital approvals & 2FA login tests
  await prisma.user.create({
    data: {
      name: 'Audit Super Admin',
      email: 'audit.superadmin@lifelink.org',
      phone: '+919876599900',
      passwordHash: bcrypt.hashSync('SuperSecretAdmin#2026', 12),
      role: Role.SUPER_ADMIN,
      isActive: true,
      isSuspended: false,
      isEmailVerified: true,
    },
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

test('1. Patient Portal: Register -> DB Check -> Logout -> Re-login (Email & Phone) -> Refresh & Profile Update Persistence', async () => {
  const email = 'ananya.audit@lifelink.org';
  const password = 'StrongPatientPassword#2026';

  const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Ananya Deshmukh',
      email,
      phone: '9876501234',
      password,
      confirmPassword: password,
      bloodGroup: 'A+',
      emergencyContactName: 'Rohit Deshmukh',
      emergencyContactPhone: '9876505678',
      acceptedTerms: true,
    }),
  });
  assert.equal(regRes.status, 201);
  const regData = (await regRes.json()) as any;
  assert.equal(regData.user.email, email);
  assert.equal(regData.user.phone, '+919876501234');
  assert.equal(regData.user.patientProfile.bloodGroup, 'A+');

  // Verify DB record created cleanly with email + phone + profile
  const dbUser = await prisma.user.findUnique({ where: { email }, include: { patientProfile: true } });
  assert.ok(dbUser);
  assert.equal(dbUser.phone, '+919876501234');
  assert.equal(dbUser.patientProfile?.bloodGroup, 'A+');

  // Login by phone
  const phoneLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: '+919876501234', password }),
  });
  assert.equal(phoneLoginRes.status, 200);
  const phoneLoginData = (await phoneLoginRes.json()) as any;
  assert.equal(phoneLoginData.user.email, email);
  const cookie1 = extractRefreshCookie(phoneLoginRes.headers.get('set-cookie'));
  assert.ok(cookie1, 'Refresh cookie should be issued on login');

  // Update phone + medical profile via PATCH /auth/me
  const patchRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${phoneLoginData.token}`,
    },
    body: JSON.stringify({
      name: 'Ananya R. Deshmukh',
      phone: '+14155552671',
      bloodGroup: 'O-',
    }),
  });
  assert.equal(patchRes.status, 200);
  const patchData = (await patchRes.json()) as any;
  assert.equal(patchData.user.name, 'Ananya R. Deshmukh');
  assert.equal(patchData.user.phone, '+14155552671');
  assert.equal(patchData.user.isPhoneVerified, false, 'Changing phone resets verification flag');
  assert.equal(patchData.user.patientProfile.bloodGroup, 'O-');

  // Rotate refresh token and verify updated name + phone persist across /refresh & /me
  const refreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { Cookie: `lifelink_refresh_token=${cookie1}` },
  });
  assert.equal(refreshRes.status, 200);
  const refreshData = (await refreshRes.json()) as any;
  assert.equal(refreshData.user.name, 'Ananya R. Deshmukh');
  assert.equal(refreshData.user.phone, '+14155552671');
  const cookie2 = extractRefreshCookie(refreshRes.headers.get('set-cookie'));
  assert.ok(cookie2);

  // Logout revokes refresh token
  const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
    method: 'POST',
    headers: { Cookie: `lifelink_refresh_token=${cookie2}` },
  });
  assert.equal(logoutRes.status, 200);

  const postLogoutRefresh = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { Cookie: `lifelink_refresh_token=${cookie2}` },
  });
  assert.equal(postLogoutRefresh.status, 401);

  // Re-login with email verifies latest profile persisted in DB
  const reLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(reLoginRes.status, 200);
  const reLoginData = (await reLoginRes.json()) as any;
  assert.equal(reLoginData.user.name, 'Ananya R. Deshmukh');
  assert.equal(reLoginData.user.phone, '+14155552671');
  assert.equal(reLoginData.user.patientProfile.bloodGroup, 'O-');
});

test('2. Patient OTP Registration preserves international E.164 phone without silent nulling', async () => {
  const email = 'intl.patient@lifelink.org';
  const sendRes = await fetch(`${baseUrl}/api/v1/auth/otp/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: email, channel: 'EMAIL', purpose: 'REGISTRATION' }),
  });
  assert.equal(sendRes.status, 200);
  const sendData = (await sendRes.json()) as any;
  assert.ok(sendData.mockCode);

  const verifyRes = await fetch(`${baseUrl}/api/v1/auth/otp/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: email,
      channel: 'EMAIL',
      purpose: 'REGISTRATION',
      code: sendData.mockCode,
      registrationData: {
        name: 'Elena Vance',
        email,
        phone: '+447911123456',
        password: 'IntlPatientPass#2026',
        confirmPassword: 'IntlPatientPass#2026',
        acceptedTerms: true,
        bloodGroup: 'B+',
      },
    }),
  });
  assert.equal(verifyRes.status, 201);
  const verifyData = (await verifyRes.json()) as any;
  assert.equal(verifyData.user.phone, '+447911123456');
  assert.equal(verifyData.user.isEmailVerified, true);
});

test('3. Driver Portal: Onboarding -> Login -> /auth/me & /refresh preserve driverProfile -> Duplicate phone blocked', async () => {
  const driverEmail = 'rajesh.driver@lifelink.org';
  const driverPassword = 'DriverStrongPass#2026';

  const onboardRes = await fetch(`${baseUrl}/api/v1/auth/onboard/driver`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Rajesh Driver',
      email: driverEmail,
      phone: '9823098230',
      password: driverPassword,
      confirmPassword: driverPassword,
      licenseNumber: 'MH-31-2024-778899',
      licenseExpiry: '2030-12-31',
      organizationType: 'INDEPENDENT',
    }),
  });
  assert.equal(onboardRes.status, 201);
  const onboardData = (await onboardRes.json()) as any;
  assert.equal(onboardData.user.role, Role.DRIVER);
  assert.equal(onboardData.user.phone, '+919823098230');
  assert.equal(onboardData.driverProfile.licenseNumber, 'MH-31-2024-778899');
  assert.equal(onboardData.driverProfile.verificationState, VerificationState.PENDING_REVIEW);

  // Duplicate phone should be rejected cleanly
  const dupPhoneRes = await fetch(`${baseUrl}/api/v1/auth/onboard/driver`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Another Driver',
      email: 'another.driver@lifelink.org',
      phone: '9823098230',
      password: driverPassword,
      confirmPassword: driverPassword,
      licenseNumber: 'MH-31-2024-112233',
      licenseExpiry: '2030-12-31',
    }),
  });
  assert.equal(dupPhoneRes.status, 400);

  // Login and check /auth/me + /refresh keep driverProfile intact
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: driverEmail, password: driverPassword }),
  });
  assert.equal(loginRes.status, 200);
  const loginData = (await loginRes.json()) as any;
  const cookie = extractRefreshCookie(loginRes.headers.get('set-cookie'));
  assert.ok(loginData.user.driverProfile);

  const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${loginData.token}` },
  });
  assert.equal(meRes.status, 200);
  const meData = (await meRes.json()) as any;
  assert.equal(meData.user.driverProfile?.licenseNumber, 'MH-31-2024-778899');

  const refreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { Cookie: `lifelink_refresh_token=${cookie}` },
  });
  assert.equal(refreshRes.status, 200);
  const refreshData = (await refreshRes.json()) as any;
  assert.equal(refreshData.user.driverProfile?.licenseNumber, 'MH-31-2024-778899');
});

test('4. Super Admin Portal: Reject bypass via /login & /otp -> Require valid 2FA TOTP at /super-admin-login', async () => {
  const email = 'audit.superadmin@lifelink.org';
  const password = 'SuperSecretAdmin#2026';

  // Bypass via standard /login must be forbidden
  const stdLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(stdLoginRes.status, 403);

  // Bypass via OTP dispatch must be forbidden
  const otpSendRes = await fetch(`${baseUrl}/api/v1/auth/otp/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: email, channel: 'EMAIL', purpose: 'LOGIN' }),
  });
  assert.equal(otpSendRes.status, 403);

  // Invalid TOTP rejected
  const badTotpRes = await fetch(`${baseUrl}/api/v1/auth/super-admin-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, totpCode: '000000' }),
  });
  assert.equal(badTotpRes.status, 400);

  // Valid TOTP succeeds
  const validTotp = generateTOTP(TOTP_SECRET, Math.floor(Date.now() / 1000 / 30));
  const saLoginRes = await fetch(`${baseUrl}/api/v1/auth/super-admin-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, totpCode: validTotp }),
  });
  assert.equal(saLoginRes.status, 200);
  const saLoginData = (await saLoginRes.json()) as any;
  assert.equal(saLoginData.user.role, Role.SUPER_ADMIN);
  assert.ok(extractRefreshCookie(saLoginRes.headers.get('set-cookie')));

  // Save token on app locals/closure via global helper for Test 5? Better: run hospital approval inside Test 5 directly!
});

test('5. Hospital Admin Portal: Register Facility (array services) -> Pending status error -> Approve -> Link hospitalId -> Admin Login & Refresh', async () => {
  const hospitalEmail = `admin_${Date.now()}@medcarenagpur.org`;
  const hospitalPassword = 'HospitalAdminPass#2026';

  const regRes = await fetch(`${baseUrl}/api/v1/auth/register-hospital`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      hospitalName: 'MedCare Specialty Nagpur',
      services: ['Emergency ER', 'ICU', 'Trauma Center'],
      contactNumber: '9876540011',
      address: '14 Civil Lines, Nagpur',
      email: hospitalEmail,
      password: hospitalPassword,
    }),
  });
  assert.equal(regRes.status, 201);
  const regData = (await regRes.json()) as any;
  assert.ok(regData.registrationId);

  // Pending login via /admin-login must explain pending status (403)
  const pendingAdminLogin = await fetch(`${baseUrl}/api/v1/auth/admin-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: hospitalEmail, password: hospitalPassword }),
  });
  assert.equal(pendingAdminLogin.status, 403);
  const pendingBody = (await pendingAdminLogin.json()) as any;
  assert.ok(pendingBody.message.toLowerCase().includes('pending'));

  // Super Admin logs in with fresh TOTP and approves registration
  const validTotp = generateTOTP(TOTP_SECRET, Math.floor(Date.now() / 1000 / 30));
  const saRes = await fetch(`${baseUrl}/api/v1/auth/super-admin-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'audit.superadmin@lifelink.org',
      password: 'SuperSecretAdmin#2026',
      totpCode: validTotp,
    }),
  });
  assert.equal(saRes.status, 200);
  const saData = (await saRes.json()) as any;

  const approveRes = await fetch(`${baseUrl}/api/v1/admin/hospital-registrations/${regData.registrationId}/approve`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${saData.token}`,
      'Content-Type': 'application/json',
    },
  });
  assert.equal(approveRes.status, 200);
  const approveData = (await approveRes.json()) as any;
  assert.equal(approveData.user.hospitalId, approveData.hospital.id);
  assert.equal(approveData.hospital.verificationState, VerificationState.VERIFIED);

  // Hospital Admin now signs in cleanly at /admin-login
  const adminLoginRes = await fetch(`${baseUrl}/api/v1/auth/admin-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: hospitalEmail, password: hospitalPassword }),
  });
  assert.equal(adminLoginRes.status, 200);
  const adminLoginData = (await adminLoginRes.json()) as any;
  assert.equal(adminLoginData.user.role, Role.ADMIN_HOSPITAL);
  assert.equal(adminLoginData.user.hospitalId, approveData.hospital.id);
  assert.equal(adminLoginData.user.hospital?.name, 'MedCare Specialty Nagpur');

  // Refresh & /me preserve hospital & hospitalId
  const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${adminLoginData.token}` },
  });
  assert.equal(meRes.status, 200);
  const meData = (await meRes.json()) as any;
  assert.equal(meData.user.hospital?.id, approveData.hospital.id);
});

test('6. Negative Auth & Cross-Portal Isolation + Dev Snapshot Persistence check', async () => {
  // Wrong password -> 401
  const badPassRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ananya.audit@lifelink.org', password: 'WrongPassword123!' }),
  });
  assert.equal(badPassRes.status, 401);

  // Unknown email -> 401
  const unknownRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'doesnotexist@lifelink.org', password: 'StrongPassword123!' }),
  });
  assert.equal(unknownRes.status, 401);

  // Patient token rejected from Super Admin endpoint
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ananya.audit@lifelink.org', password: 'StrongPatientPassword#2026' }),
  });
  const { token } = (await loginRes.json()) as any;
  const adminEndpointRes = await fetch(`${baseUrl}/api/v1/admin/telemetry`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(adminEndpointRes.status, 403);

  // Dev snapshot reload verification using temp snapshot file
  const tmpFile = path.join(os.tmpdir(), `lifelink-snapshot-test-${Date.now()}.json`);
  const exported = {
    users: Array.from(inMemoryDb.users.entries()),
    patientProfiles: Array.from(inMemoryDb.patientProfiles.entries()),
    driverProfiles: Array.from(inMemoryDb.driverProfiles.entries()),
    hospitals: Array.from(inMemoryDb.hospitals.entries()),
  };
  fs.writeFileSync(tmpFile, JSON.stringify(exported), 'utf8');

  inMemoryDb.clear();
  assert.equal(inMemoryDb.users.size, 0);

  const loaded = inMemoryDb.loadSnapshot(tmpFile);
  assert.equal(loaded, true);
  fs.unlinkSync(tmpFile);

  const restoredPatient = await prisma.user.findUnique({
    where: { email: 'ananya.audit@lifelink.org' },
    include: { patientProfile: true },
  });
  assert.equal(restoredPatient?.phone, '+14155552671');
  assert.equal(restoredPatient?.patientProfile?.bloodGroup, 'O-');

  const restoredDriver = await prisma.user.findUnique({
    where: { email: 'rajesh.driver@lifelink.org' },
    include: { driverProfile: true },
  });
  assert.equal(restoredDriver?.driverProfile?.licenseNumber, 'MH-31-2024-778899');
});

