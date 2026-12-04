process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { Server } from 'socket.io';
import { Role, VerificationState } from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { setupSocketHandlers } from '../src/socket';
import { generateTokens } from '../src/services/tokenService';

let server: http.Server;
let baseUrl: string;
let ioServer: Server;

let userAToken: string;
let userAId: string;
let userBToken: string;
let userBId: string;
let driverToken: string;
let slotId: string;
let notificationIdsA: string[] = [];

test.before(async () => {
  inMemoryDb.clear();

  server = http.createServer(app);
  ioServer = new Server(server, { cors: { origin: '*' } });
  setupSocketHandlers(ioServer);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  ioServer.close();
  server.close();
});

test('1. Newly registered patients have zero notifications and unread count = 0', async () => {
  const regA = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Patient Alpha',
      email: 'alpha.notif@lifelink.in',
      password: 'SecurePassword!2026',
      phone: '+919800011101',
      acceptedTerms: true,
    }),
  });
  assert.equal(regA.status, 201);
  const bodyA = (await regA.json()) as any;
  userAToken = bodyA.accessToken || bodyA.token;
  userAId = bodyA.user.id;
  assert.ok(userAToken);

  const regB = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Patient Beta',
      email: 'beta.notif@lifelink.in',
      password: 'SecurePassword!2026',
      phone: '+919800011102',
      acceptedTerms: true,
    }),
  });
  assert.equal(regB.status, 201);
  const bodyB = (await regB.json()) as any;
  userBToken = bodyB.accessToken || bodyB.token;
  userBId = bodyB.user.id;
  assert.ok(userBToken);

  const notifListA = await fetch(`${baseUrl}/api/v1/notifications`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(notifListA.status, 200);
  const listDataA = (await notifListA.json()) as any;
  assert.equal(listDataA.data.notifications.length, 0);
  assert.equal(listDataA.data.unreadCount, 0);

  const unreadResA = await fetch(`${baseUrl}/api/v1/notifications/unread-count`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(unreadResA.status, 200);
  const unreadDataA = (await unreadResA.json()) as any;
  assert.equal(unreadDataA.data.unreadCount, 0);
});

test('2. Reading /api/v1/hospitals/capacities does NOT fabricate hospital bookings', async () => {
  const hospAdmin = await prisma.user.create({
    data: {
      name: 'Facility Admin',
      email: 'admin.emptyfacility@lifelink.in',
      passwordHash: 'hash-hosp-admin',
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });

  const hospital = await prisma.hospital.create({
    data: {
      name: 'Empty Bed Facility',
      address: 'Nagpur',
      contactNumber: '+917120001111',
      lat: 21.1458,
      lng: 79.0882,
      adminUserId: hospAdmin.id,
      verificationState: VerificationState.VERIFIED,
    },
  });

  const capRes = await fetch(`${baseUrl}/api/v1/hospitals/capacities`);
  assert.equal(capRes.status, 200);

  const bookings = await prisma.hospitalBooking.findMany({ where: { hospitalId: hospital.id } });
  assert.equal(bookings.length, 0, 'Reading hospital capacities must never auto-seed fake inpatient bookings');

  // Seed future doctor slot for real appointment booking test
  const doctor = await prisma.doctor.create({
    data: {
      hospitalId: hospital.id,
      name: 'Dr. Kavita Deshmukh',
      specialization: 'General Medicine',
      consultationFee: 400,
      isActive: true,
    },
  });
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  const slot = await prisma.doctorSlot.create({
    data: {
      doctorId: doctor.id,
      date: tomorrow,
      startTime: '11:00',
      endTime: '12:00',
      maxPatients: 5,
      bookedCount: 0,
    },
  });
  slotId = slot.id;
});

test('3. Real events (appointment booking, break-glass Medical ID scan, password change) persist scoped notifications', async () => {
  // Event 1: Appointment booking by User A
  const bookRes = await fetch(`${baseUrl}/api/v1/appointments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userAToken}`,
    },
    body: JSON.stringify({ slotId, symptoms: 'Routine checkup' }),
  });
  assert.equal(bookRes.status, 201);

  // Event 2: Break-glass Medical ID access on User A by a responder Driver
  const profileSaveRes = await fetch(`${baseUrl}/api/v1/emergency-profile`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userAToken}`,
    },
    body: JSON.stringify({ bloodGroup: 'O+', allergies: 'None' }),
  });
  assert.equal(profileSaveRes.status, 200);
  const profileData = (await profileSaveRes.json()) as any;
  const qrToken = profileData.profile.emergencyAccessToken;
  assert.ok(qrToken);

  const driver = await prisma.user.create({
    data: {
      name: 'Responder Amit',
      email: 'responder.amit@lifelink.in',
      passwordHash: 'hash-driver',
      role: Role.DRIVER,
      isActive: true,
    },
  });
  driverToken = generateTokens({ id: driver.id, email: driver.email, role: driver.role, name: driver.name }).accessToken;

  const scanRes = await fetch(`${baseUrl}/api/v1/emergency-profile/break-glass`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${driverToken}`,
    },
    body: JSON.stringify({ token: qrToken, accessReason: 'Emergency roadside trauma check' }),
  });
  assert.equal(scanRes.status, 200);

  // Event 3: Password change by User A
  const pwRes = await fetch(`${baseUrl}/api/v1/auth/change-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userAToken}`,
    },
    body: JSON.stringify({
      currentPassword: 'SecurePassword!2026',
      newPassword: 'UpdatedPassword!2026',
    }),
  });
  assert.equal(pwRes.status, 200);

  // Re-login with updated password so token & DB persistence across session boundary are verified
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'alpha.notif@lifelink.in',
      password: 'UpdatedPassword!2026',
    }),
  });
  assert.equal(loginRes.status, 200);
  const loginData = (await loginRes.json()) as any;
  userAToken = loginData.accessToken || loginData.token;

  const listRes = await fetch(`${baseUrl}/api/v1/notifications`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(listRes.status, 200);
  const listBody = (await listRes.json()) as any;
  assert.equal(listBody.data.notifications.length, 3);
  assert.equal(listBody.data.unreadCount, 3);

  const types = listBody.data.notifications.map((n: any) => n.type);
  assert.ok(types.includes('APPOINTMENT_CONFIRMED'));
  assert.ok(types.includes('MEDICAL_ID_ACCESSED'));
  assert.ok(types.includes('ACCOUNT_SECURITY'));
  for (const n of listBody.data.notifications) {
    assert.equal(n.recipientId, userAId);
    assert.equal(n.isRead, false);
    assert.equal(n.readAt ?? null, null);
    assert.ok(n.createdAt);
  }
  notificationIdsA = listBody.data.notifications.map((n: any) => n.id);

  // User B must STILL have 0 notifications (strict per-user isolation)
  const listResB = await fetch(`${baseUrl}/api/v1/notifications`, {
    headers: { Authorization: `Bearer ${userBToken}` },
  });
  assert.equal(listResB.status, 200);
  const listBodyB = (await listResB.json()) as any;
  assert.equal(listBodyB.data.notifications.length, 0);
  assert.equal(listBodyB.data.unreadCount, 0);
});

test('4. Pagination (skip/take parity), cross-user isolation, read/readAt persistence, mark-all-read, and delete', async () => {
  // Pagination page 1 & page 2 must return disjoint IDs
  const page1Res = await fetch(`${baseUrl}/api/v1/notifications?page=1&limit=2`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  const page2Res = await fetch(`${baseUrl}/api/v1/notifications?page=2&limit=2`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  const p1 = (await page1Res.json()) as any;
  const p2 = (await page2Res.json()) as any;
  assert.equal(p1.data.notifications.length, 2);
  assert.equal(p2.data.notifications.length, 1);
  assert.ok(!p1.data.notifications.some((n: any) => n.id === p2.data.notifications[0].id));

  // Cross-user isolation: User B cannot read/mark/delete User A notification
  const targetId = notificationIdsA[0];
  const unauthRead = await fetch(`${baseUrl}/api/v1/notifications/${targetId}/read`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${userBToken}` },
  });
  assert.equal(unauthRead.status, 403);

  const unauthDel = await fetch(`${baseUrl}/api/v1/notifications/${targetId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${userBToken}` },
  });
  assert.equal(unauthDel.status, 403);

  // Mark one notification read and verify readAt timestamp & unreadCount decrement
  const markOneRes = await fetch(`${baseUrl}/api/v1/notifications/${targetId}/read`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(markOneRes.status, 200);
  const markOneBody = (await markOneRes.json()) as any;
  assert.equal(markOneBody.data.notification.isRead, true);
  assert.ok(markOneBody.data.notification.readAt);

  const unreadAfterOne = await fetch(`${baseUrl}/api/v1/notifications/unread-count`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(((await unreadAfterOne.json()) as any).data.unreadCount, 2);

  // Mark all remaining read
  const markAllRes = await fetch(`${baseUrl}/api/v1/notifications/mark-all-read`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(markAllRes.status, 200);
  assert.equal(((await markAllRes.json()) as any).data.count, 2);

  const unreadAfterAll = await fetch(`${baseUrl}/api/v1/notifications/unread-count`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(((await unreadAfterAll.json()) as any).data.unreadCount, 0);

  // Delete one notification and confirm persistence
  const delRes = await fetch(`${baseUrl}/api/v1/notifications/${targetId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  assert.equal(delRes.status, 200);

  const finalListRes = await fetch(`${baseUrl}/api/v1/notifications`, {
    headers: { Authorization: `Bearer ${userAToken}` },
  });
  const finalList = (await finalListRes.json()) as any;
  assert.equal(finalList.data.notifications.length, 2);
  assert.equal(finalList.data.unreadCount, 0);
  assert.ok(finalList.data.notifications.every((n: any) => n.isRead && n.readAt));
});
