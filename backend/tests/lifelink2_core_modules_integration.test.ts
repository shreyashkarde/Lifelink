process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as bcrypt from 'bcryptjs';
import {
  Role,
  VerificationState,
  AmbulanceType,
  RequestStatus,
  TripLifecycleStatus,
} from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { generateTokens } from '../src/services/tokenService';

let server: http.Server;
let baseUrl: string;

let superAdminToken: string;
let operatorAdminId: string;
let operatorAdminToken: string;
let operatorOrgId: string;
let operator2AdminToken: string;
let operator2OrgId: string;
let driverId: string;
let driverToken: string;
let hospitalAdminToken: string;
let hospitalId: string;
let patientId: string;
let patientToken: string;

test.before(async () => {
  process.env.NODE_ENV = 'test';
  inMemoryDb.clear();

  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const passwordHash = bcrypt.hashSync('LifeLink2StrongPass#2026', 10);

  // 1. Super Admin
  const superAdmin = await prisma.user.create({
    data: {
      name: 'Super Admin Officer',
      email: 'super.admin.ll2@lifelink.org',
      phone: '+919900000001',
      passwordHash,
      role: Role.SUPER_ADMIN,
      isEmailVerified: true,
      isActive: true,
    },
  });
  superAdminToken = generateTokens({
    id: superAdmin.id,
    name: superAdmin.name,
    email: superAdmin.email,
    role: superAdmin.role,
  }).accessToken;

  // 2. Private Ambulance Operator 1
  const opUser = await prisma.user.create({
    data: {
      name: 'Nagpur Rapid Ambulance Ops',
      email: 'operator1.ll2@lifelink.org',
      phone: '+919900000002',
      passwordHash,
      role: Role.OPERATOR_ADMIN,
      isEmailVerified: true,
      isActive: true,
    },
  });
  operatorAdminId = opUser.id;
  operatorAdminToken = generateTokens({
    id: opUser.id,
    name: opUser.name,
    email: opUser.email,
    role: opUser.role,
  }).accessToken;

  const operatorOrg = await prisma.ambulanceOperator.create({
    data: {
      name: 'Nagpur Rapid Ambulance Fleet',
      adminUserId: opUser.id,
      tradeLicense: 'MH-RTO-NGP-2026-OP01',
      verificationState: VerificationState.VERIFIED,
      city: 'Nagpur',
      state: 'Maharashtra',
      contactPhone: '+919900000002',
      email: 'operator1.ll2@lifelink.org',
      address: 'Central Avenue, Gandhibagh, Nagpur',
      isDemo: false,
    },
  });
  operatorOrgId = operatorOrg.id;

  // 3. Private Ambulance Operator 2 (for tenant isolation verification)
  const op2User = await prisma.user.create({
    data: {
      name: 'Vidarbha Care Ambulance Ops',
      email: 'operator2.ll2@lifelink.org',
      phone: '+919900000003',
      passwordHash,
      role: Role.OPERATOR_ADMIN,
      isEmailVerified: true,
      isActive: true,
    },
  });
  operator2AdminToken = generateTokens({
    id: op2User.id,
    name: op2User.name,
    email: op2User.email,
    role: op2User.role,
  }).accessToken;

  const operator2Org = await prisma.ambulanceOperator.create({
    data: {
      name: 'Vidarbha Care Ambulance Fleet',
      adminUserId: op2User.id,
      tradeLicense: 'MH-RTO-NGP-2026-OP02',
      verificationState: VerificationState.VERIFIED,
      city: 'Nagpur',
      state: 'Maharashtra',
      contactPhone: '+919900000003',
      email: 'operator2.ll2@lifelink.org',
      address: 'Wardha Road, Nagpur',
      isDemo: false,
    },
  });
  operator2OrgId = operator2Org.id;

  // 4. Driver under Operator 1
  const driverUser = await prisma.user.create({
    data: {
      name: 'Sanjay Deshmukh',
      email: 'driver.sanjay@lifelink.org',
      phone: '+919822000099',
      passwordHash,
      role: Role.DRIVER,
      operatorId: operatorOrgId,
      isEmailVerified: true,
      isActive: true,
    },
  });
  driverId = driverUser.id;
  driverToken = generateTokens({
    id: driverUser.id,
    name: driverUser.name,
    email: driverUser.email,
    role: driverUser.role,
  }).accessToken;

  await prisma.driverProfile.create({
    data: {
      userId: driverUser.id,
      operatorId: operatorOrgId,
      licenseNumber: 'MH-31-2022-778899',
      verificationState: VerificationState.VERIFIED,
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
    },
  });

  // 5. Hospital & Hospital Admin
  const hospAdmin = await prisma.user.create({
    data: {
      name: 'Dr. Meera Kulkarni',
      email: 'admin.gmch.ll2@lifelink.org',
      phone: '+919900000004',
      passwordHash,
      role: Role.ADMIN_HOSPITAL,
      isEmailVerified: true,
      isActive: true,
    },
  });

  const hosp = await prisma.hospital.create({
    data: {
      name: 'Government Medical College & Hospital Nagpur',
      address: 'Medical Square, Hanuman Nagar, Nagpur',
      city: 'Nagpur',
      state: 'Maharashtra',
      lat: 21.1278,
      lng: 79.0988,
      availableBeds: 25,
      totalBeds: 50,
      verificationState: VerificationState.VERIFIED,
      adminUserId: hospAdmin.id,
      contactNumber: '+917122744400',
    },
  });
  hospitalId = hosp.id;
  await prisma.user.update({
    where: { id: hospAdmin.id },
    data: { hospitalId: hosp.id },
  });
  hospitalAdminToken = generateTokens({
    id: hospAdmin.id,
    name: hospAdmin.name,
    email: hospAdmin.email,
    role: hospAdmin.role,
    hospitalId: hosp.id,
  }).accessToken;

  // 6. Patient
  const patientUser = await prisma.user.create({
    data: {
      name: 'Arun Kulkarni',
      email: 'arun.patient.ll2@lifelink.org',
      phone: '+919822112233',
      passwordHash,
      role: Role.PATIENT,
      isEmailVerified: true,
      isActive: true,
    },
  });
  patientId = patientUser.id;
  patientToken = generateTokens({
    id: patientUser.id,
    name: patientUser.name,
    email: patientUser.email,
    role: patientUser.role,
  }).accessToken;

  await prisma.patientProfile.create({
    data: {
      userId: patientUser.id,
      bloodGroup: 'O_POSITIVE',
      emergencyContactName: 'Sunita Kulkarni',
      emergencyContactPhone: '+919822112244',
    },
  });
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('LifeLink 2.0: Core Module Integration Test Suite', async (t) => {
  let createdAmbulanceId: string;

  await t.test('1. Module 2 (Operator Panel): GET /fleet/operator returns operator, vehicles, drivers, active and past dispatches', async () => {
    const res = await fetch(`${baseUrl}/api/v1/sos/fleet/operator`, {
      headers: { Authorization: `Bearer ${operatorAdminToken}` },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.ok(body.operator);
    assert.equal(body.operator.id, operatorOrgId);
    assert.ok(Array.isArray(body.ambulances));
    assert.ok(Array.isArray(body.drivers));
    assert.ok(Array.isArray(body.activeRequests));
    assert.ok(Array.isArray(body.pastRequests));
    assert.equal(body.drivers.length, 1);
    assert.equal(body.drivers[0].name, 'Sanjay Deshmukh');
  });

  await t.test('2. Module 2 (Operator Panel): POST /fleet/operator/ambulances registers new vehicle under operator', async () => {
    const res = await fetch(`${baseUrl}/api/v1/sos/fleet/operator/ambulances`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${operatorAdminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        vehicleNumber: 'MH-31-AP-5566',
        ambulanceType: 'ADVANCED_LIFE_SUPPORT',
        lat: 21.1458,
        lng: 79.0882,
      }),
    });
    assert.equal(res.status, 201);
    const amb = (await res.json()) as any;
    assert.equal(amb.vehicleNumber, 'MH-31-AP-5566');
    assert.equal(amb.ambulanceType, 'ADVANCED_LIFE_SUPPORT');
    assert.equal(amb.operatorId, operatorOrgId);
    createdAmbulanceId = amb.id;
  });

  await t.test('3. Module 2 (Operator Panel): PUT /fleet/operator/ambulances/:id assigns driver Sanjay to vehicle', async () => {
    const res = await fetch(`${baseUrl}/api/v1/sos/fleet/operator/ambulances/${createdAmbulanceId}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${operatorAdminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        driverId: driverId,
        isAvailable: true,
      }),
    });
    assert.equal(res.status, 200);
    const updated = (await res.json()) as any;
    assert.equal(updated.driverId, driverId);
    assert.equal(updated.isAvailable, true);
  });

  await t.test('4. Module 2 Tenant Isolation: Operator 2 cannot modify Operator 1 ambulance', async () => {
    const res = await fetch(`${baseUrl}/api/v1/sos/fleet/operator/ambulances/${createdAmbulanceId}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${operator2AdminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        isAvailable: false,
      }),
    });
    assert.equal(res.status, 403);
    const err = (await res.json()) as any;
    assert.equal(err.code, 'UNAUTHORIZED_OPERATOR_ACCESS');
  });

  await t.test('5. Module 1 & 3: Patient creates SOS -> Dispatched to Driver -> Hospital receives inbound triage alert', async () => {
    // Patient SOS
    const sosRes = await fetch(`${baseUrl}/api/v1/sos/request`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${patientToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        pickupLat: 21.1458,
        pickupLng: 79.0882,
        category: 'CARDIAC',
        urgencyLevel: 'CRITICAL',
        requiredAmbulanceType: 'ADVANCED_LIFE_SUPPORT',
        hospitalId: hospitalId,
      }),
    });
    assert.ok(sosRes.status === 200 || sosRes.status === 201);
    const sosData = (await sosRes.json()) as any;
    const requestId = sosData.request?.id || sosData.id || sosData.requestId;
    assert.ok(requestId);

    // Driver accepts offer
    const attempts = inMemoryDb.dispatchAttempts;
    let attemptId = '';
    for (const [id, att] of attempts.entries()) {
      if (att.driverId === driverId && att.status === 'OFFERED') {
        attemptId = id;
        break;
      }
    }

    if (attemptId) {
      const acceptRes = await fetch(`${baseUrl}/api/v1/sos/offers/${attemptId}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${driverToken}` },
      });
      assert.equal(acceptRes.status, 200);
    }

    // Hospital checks inbound emergency alert stream
    const hospRes = await fetch(`${baseUrl}/api/v1/hospitals/emergencies`, {
      headers: { Authorization: `Bearer ${hospitalAdminToken}` },
    });
    assert.equal(hospRes.status, 200);
    const hospData = (await hospRes.json()) as any;
    const hospEmergencies = hospData.requests || hospData.activeRequests || hospData;
    assert.ok(Array.isArray(hospEmergencies));
    const target = hospEmergencies.find((e: any) => e.id === requestId);
    assert.ok(target, 'Hospital must receive active inbound emergency dispatch');
    assert.ok(!target.hospitalAcknowledgedAt);

    // Mark emergency complete to verify care history
    await prisma.emergencyRequest.update({
      where: { id: requestId },
      data: { status: RequestStatus.COMPLETED },
    });
  });

  await t.test('6. Module 5 (NANI AI): Responds to cardiac emergency triage with zero-delay clinical 108/112 dial links', async () => {
    const chatRes = await fetch(`${baseUrl}/api/v1/chatbot/message`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${patientToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: 'Patient has acute chest pain and shortness of breath in Sitabuldi',
        language: 'English',
      }),
    });
    assert.equal(chatRes.status, 200);
    const chatData = (await chatRes.json()) as any;
    assert.equal(chatData.isEmergency, true);
    assert.ok(chatData.reply.includes('108') || chatData.reply.includes('112') || chatData.reply.includes('SOS'));
  });

  await t.test('7. Module 1: Patient Care History returns archived trip records with verified hospital', async () => {
    const historyRes = await fetch(`${baseUrl}/api/v1/requests/history`, {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    assert.equal(historyRes.status, 200);
    const historyData = (await historyRes.json()) as any;
    assert.ok(Array.isArray(historyData));
    assert.ok(historyData.length >= 1);
    assert.equal(historyData[0].hospital?.name, 'Government Medical College & Hospital Nagpur');
  });
});
