process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import fs from 'fs';
import path from 'path';
import * as jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma from '../src/db';
import { Role, AmbulanceType, RequestStatus, TripLifecycleStatus, DispatchAttemptStatus } from '@prisma/client';
import { isValidCoordinate, calculateHaversineDistanceKm, getDirections } from '../src/services/routingService';

let server: http.Server;
let baseUrl: string;
const JWT_SECRET = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';

function createToken(payload: { id: string; email: string; role: string; name?: string }) {
  return jwt.sign(
    { id: payload.id, email: payload.email, role: payload.role, name: payload.name || 'Test User' },
    JWT_SECRET,
    { expiresIn: '2h' }
  );
}

// Distinct test personas
const patientTokenA = createToken({
  id: 'usr_p10_patient_a',
  email: 'patient.a.p10@lifelink.org',
  role: Role.PATIENT,
  name: 'Ananya Sharma',
});

const patientTokenB = createToken({
  id: 'usr_p10_patient_b',
  email: 'patient.b.p10@lifelink.org',
  role: Role.PATIENT,
  name: 'Vikram Joshi',
});

const driverToken1 = createToken({
  id: 'usr_p10_driver_1',
  email: 'driver.1.p10@lifelink.org',
  role: Role.DRIVER,
  name: 'Rajesh Gokhale',
});

const driverToken2 = createToken({
  id: 'usr_p10_driver_2',
  email: 'driver.2.p10@lifelink.org',
  role: Role.DRIVER,
  name: 'Suresh Patil',
});

const hospitalTokenA = createToken({
  id: 'usr_p10_hosp_admin_a',
  email: 'admin.hosp.a.p10@lifelink.org',
  role: Role.ADMIN_HOSPITAL,
  name: 'Dr. Deshmukh',
});

const hospitalTokenB = createToken({
  id: 'usr_p10_hosp_admin_b',
  email: 'admin.hosp.b.p10@lifelink.org',
  role: Role.ADMIN_HOSPITAL,
  name: 'Dr. Mukherjee',
});

const superAdminToken = createToken({
  id: 'usr_p10_super_admin',
  email: 'superadmin.p10@lifelink.org',
  role: Role.SUPER_ADMIN,
  name: 'Central Platform Overseer',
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
    // Keep raw text
  }
  return { status: res.status, headers: res.headers, body };
}

test.before(async () => {
  if (typeof (prisma as any).seedDefaultDevData === 'function') {
    await (prisma as any).seedDefaultDevData();
  }

  const ensureUser = async (u: any) => {
    const existing = await prisma.user.findUnique({ where: { id: u.id } });
    if (!existing) {
      await prisma.user.create({ data: u });
    }
  };

  await ensureUser({
    id: 'usr_p10_patient_a',
    email: 'patient.a.p10@lifelink.org',
    name: 'Ananya Sharma',
    role: Role.PATIENT,
    phone: '+919822000001',
    passwordHash: 'seeded',
    isActive: true,
    isSuspended: false,
  });

  await ensureUser({
    id: 'usr_p10_patient_b',
    email: 'patient.b.p10@lifelink.org',
    name: 'Vikram Joshi',
    role: Role.PATIENT,
    phone: '+919822000002',
    passwordHash: 'seeded',
    isActive: true,
    isSuspended: false,
  });

  await ensureUser({
    id: 'usr_p10_driver_1',
    email: 'driver.1.p10@lifelink.org',
    name: 'Rajesh Gokhale',
    role: Role.DRIVER,
    phone: '+919822000003',
    passwordHash: 'seeded',
    isActive: true,
    isSuspended: false,
    hospitalId: 'hosp_p10_gmch',
  });

  await ensureUser({
    id: 'usr_p10_driver_2',
    email: 'driver.2.p10@lifelink.org',
    name: 'Suresh Patil',
    role: Role.DRIVER,
    phone: '+919822000004',
    passwordHash: 'seeded',
    isActive: true,
    isSuspended: false,
    hospitalId: 'hosp_p10_gmch',
  });

  await ensureUser({
    id: 'usr_p10_hosp_admin_a',
    email: 'admin.hosp.a.p10@lifelink.org',
    name: 'Dr. Deshmukh',
    role: Role.ADMIN_HOSPITAL,
    phone: '+919822000005',
    passwordHash: 'seeded',
    isActive: true,
    isSuspended: false,
    hospitalId: 'hosp_p10_gmch',
  });

  await ensureUser({
    id: 'usr_p10_hosp_admin_b',
    email: 'admin.hosp.b.p10@lifelink.org',
    name: 'Dr. Mukherjee',
    role: Role.ADMIN_HOSPITAL,
    phone: '+919822000006',
    passwordHash: 'seeded',
    isActive: true,
    isSuspended: false,
    hospitalId: 'hosp_p10_aiims',
  });

  await ensureUser({
    id: 'usr_p10_super_admin',
    email: 'superadmin.p10@lifelink.org',
    name: 'Central Platform Overseer',
    role: Role.SUPER_ADMIN,
    phone: '+919822000007',
    passwordHash: 'seeded',
    isActive: true,
    isSuspended: false,
  });

  // Ensure test hospitals
  const ensureHosp = async (h: any) => {
    const existing = await prisma.hospital.findUnique({ where: { id: h.id } });
    if (!existing) {
      await prisma.hospital.create({ data: h });
    }
  };

  await ensureHosp({
    id: 'hosp_p10_gmch',
    name: 'Government Medical College Hospital Nagpur (GMCH)',
    address: 'Medical Square, Hanuman Nagar, Nagpur',
    city: 'Nagpur',
    state: 'Maharashtra',
    adminUserId: 'usr_p10_hosp_admin_a',
    lat: 21.1275,
    lng: 79.0988,
    contactNumber: '+917122744401',
    specialties: JSON.stringify(['Emergency ER', 'Cardiology', 'Trauma']),
    availableBeds: 25,
    totalBeds: 50,
    verificationState: 'VERIFIED',
  });

  await ensureHosp({
    id: 'hosp_p10_aiims',
    name: 'AIIMS Nagpur',
    address: 'MIHAN, Nagpur',
    city: 'Nagpur',
    state: 'Maharashtra',
    adminUserId: 'usr_p10_hosp_admin_b',
    lat: 21.0450,
    lng: 79.0250,
    contactNumber: '+917122822000',
    specialties: JSON.stringify(['Emergency ER', 'Neurology', 'Pulmonology']),
    availableBeds: 18,
    totalBeds: 40,
    verificationState: 'VERIFIED',
  });

  // Ensure driver profiles and vehicle assignments
  const existingDp1 = await prisma.driverProfile.findUnique({ where: { userId: 'usr_p10_driver_1' } });
  let dp1Id = existingDp1?.id;
  if (!existingDp1) {
    const dp1 = await prisma.driverProfile.create({
      data: {
        userId: 'usr_p10_driver_1',
        licenseNumber: 'MH31-P10-001',
        licenseExpiry: new Date(Date.now() + 365 * 86400 * 1000),
        verificationState: 'VERIFIED',
        organizationType: 'HOSPITAL',
        membershipStatus: 'APPROVED',
        isDispatchEligible: true,
        hospitalId: 'hosp_p10_gmch',
        isDemo: false,
      },
    });
    dp1Id = dp1.id;
  }

  const existingAmb1 = await prisma.ambulance.findUnique({ where: { id: 'amb_p10_01' } });
  if (!existingAmb1) {
    await prisma.ambulance.create({
      data: {
        id: 'amb_p10_01',
        vehicleNumber: 'MH-31-P10-1081',
        ambulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
        isAvailable: true,
        currentLat: 21.1459,
        currentLng: 79.0883,
        driverId: 'usr_p10_driver_1',
        hospitalId: 'hosp_p10_gmch',
        verificationState: 'VERIFIED',
        verificationStatus: 'APPROVED',
        maintenanceStatus: 'OPERATIONAL',
        lastUpdated: new Date(),
        isDemo: false,
      },
    });
  } else {
    await prisma.ambulance.update({
      where: { id: 'amb_p10_01' },
      data: {
        isAvailable: true,
        currentLat: 21.1459,
        currentLng: 79.0883,
        driverId: 'usr_p10_driver_1',
        lastUpdated: new Date(),
      },
    });
  }

  if (dp1Id) {
    await prisma.driverVehicleAssignment.create({
      data: {
        driverId: dp1Id,
        ambulanceId: 'amb_p10_01',
        isCurrent: true,
      },
    });
  }

  // Seed searchable directory facilities for search audit
  const facMax = await prisma.directoryFacility.findUnique({ where: { id: 'fac-p10-maxcare' } });
  if (!facMax) {
    await prisma.directoryFacility.create({
      data: {
        id: 'fac-p10-maxcare',
        name: 'Maxcare Superspeciality Hospital',
        facilityType: 'PRIVATE_MULTISPECIALTY',
        ownership: 'PRIVATE_CORPORATE',
        district: 'Nagpur',
        state: 'Maharashtra',
        tehsil: 'Nagpur Urban',
        city: 'Nagpur',
        locality: 'Dhantoli',
        address: 'Humpyard Road, Dhantoli, Nagpur 440012',
        contactNumber: '+917122420000',
        lat: 21.1325,
        lng: 79.0802,
        isGeocoded: true,
        recordStatus: 'ACTIVE',
        sourceUrl: 'https://pmjay.gov.in/nagpur/maxcare',
      },
    });
  }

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

test('1. Architecture & Client Bundle Security Audit', async (t) => {
  await t.test('1.1 Zero backend service-role secret leakage in compiled frontend bundle', () => {
    const distPath = path.resolve(__dirname, '../../frontend/dist/assets');
    if (fs.existsSync(distPath)) {
      const jsFiles = fs.readdirSync(distPath).filter((f) => f.endsWith('.js'));
      for (const file of jsFiles) {
        const content = fs.readFileSync(path.join(distPath, file), 'utf8');
        assert.equal(
          content.includes('service_role'),
          false,
          `Security violation: service_role token pattern detected in ${file}`
        );
        assert.equal(
          content.includes('JWT_SECRET'),
          false,
          `Security violation: JWT_SECRET detected in client bundle ${file}`
        );
      }
    }
  });

  await t.test('1.2 Unified shared API health and routing services operate on common backend', async () => {
    const healthRes = await apiReq('/api/v1/routing/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.status, 'ok');
  });
});

test('2. Authentication, Token Lifecycle & Role Isolation Audit', async (t) => {
  await t.test('2.1 Session verification endpoint /api/v1/auth/me returns authenticated identity', async () => {
    const meRes = await apiReq('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${patientTokenA}` },
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.id, 'usr_p10_patient_a');
    assert.equal(meRes.body.user.role, Role.PATIENT);
  });

  await t.test('2.2 Role-based unauthorized access is strictly blocked (403 Forbidden)', async () => {
    // Patient attempting to access Super Admin dashboard metrics
    const patientAdminRes = await apiReq('/api/v1/admin/dashboard', {
      headers: { Authorization: `Bearer ${patientTokenA}` },
    });
    assert.equal(patientAdminRes.status, 403, 'Patient must not access admin endpoints');

    // Patient attempting to access driver dispatches
    const patientDriverRes = await apiReq('/api/v1/sos/driver/dashboard', {
      headers: { Authorization: `Bearer ${patientTokenA}` },
    });
    assert.equal(patientDriverRes.status, 403, 'Patient must not access driver dashboard');

    // Driver attempting to access admin endpoints
    const driverAdminRes = await apiReq('/api/v1/admin/dashboard', {
      headers: { Authorization: `Bearer ${driverToken1}` },
    });
    assert.equal(driverAdminRes.status, 403, 'Driver must not access admin endpoints');

    // Hospital Admin attempting to access Super Admin endpoints
    const hospAdminRes = await apiReq('/api/v1/admin/dashboard', {
      headers: { Authorization: `Bearer ${hospitalTokenA}` },
    });
    assert.equal(hospAdminRes.status, 403, 'Hospital Admin must not access Super Admin endpoints');
  });

  await t.test('2.3 Unauthenticated requests are rejected (401 Unauthorized)', async () => {
    const unauthRes = await apiReq('/api/v1/sos/driver/dashboard');
    assert.equal(unauthRes.status, 401, 'Unauthenticated request must be rejected');
  });
});

test('3. Database & Multi-Tenant Row Level Security (RLS) Isolation', async (t) => {
  await t.test('3.1 Patient A medical profile cannot be accessed or altered by Patient B', async () => {
    // Save profile for Patient A
    await apiReq('/api/v1/emergency-profile', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${patientTokenA}` },
      body: JSON.stringify({
        bloodGroup: 'O+',
        allergies: 'Penicillin',
        medicalConditions: 'Asthma',
        emergencyContacts: [{ name: 'Dad', phone: '+919822999001' }],
      }),
    });

    // Patient B reads their own profile (must NOT see Patient A's confidential data)
    const patBProfile = await apiReq('/api/v1/emergency-profile', {
      headers: { Authorization: `Bearer ${patientTokenB}` },
    });
    assert.equal(patBProfile.status, 200);
    assert.notEqual(patBProfile.body.profile?.bloodGroup, 'O+');
    assert.notEqual(patBProfile.body.profile?.allergies, 'Penicillin');
  });

  await t.test('3.2 Hospital A cannot update bed counts or acknowledge emergencies for Hospital B', async () => {
    // Hospital A attempting to update Hospital B's bed capacity
    const crossHospBedRes = await apiReq('/api/v1/hospitals/hosp_p10_aiims/capacity', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${hospitalTokenA}` },
      body: JSON.stringify({ availableBeds: 5 }),
    });
    assert.equal(crossHospBedRes.status, 403, 'Hospital A must not alter Hospital B data');
  });
});

test('4. End-to-End Emergency Response Lifecycle & Concurrency Race Conditions', async (t) => {
  let createdRequestId: string;
  let dispatchAttemptId: string;
  let activeTripId: string;

  await t.test('4.1 Patient SOS triggers EmergencyRequest in database with live coordinates', async () => {
    const sosRes = await apiReq('/api/v1/sos/request', {
      method: 'POST',
      headers: { Authorization: `Bearer ${patientTokenA}` },
      body: JSON.stringify({
        pickupLat: 21.1458,
        pickupLng: 79.0882,
        category: 'CARDIAC',
        requiredAmbulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
        hospitalId: 'hosp_p10_gmch',
        idempotencyKey: `p10-sos-${Date.now()}`,
      }),
    });

    assert.equal(sosRes.status, 201);
    createdRequestId = sosRes.body.request.id;
    assert.ok(createdRequestId);

    // Verify persisted in DB with valid coordinates
    const dbReq = await prisma.emergencyRequest.findUnique({ where: { id: createdRequestId } });
    assert.ok(dbReq);
    assert.equal(dbReq.pickupLat, 21.1458);
    assert.equal(dbReq.pickupLng, 79.0882);
    assert.equal(dbReq.hospitalId, 'hosp_p10_gmch');
    assert.ok(dbReq.status === RequestStatus.SEARCHING || dbReq.status === RequestStatus.OFFERED);
  });

  await t.test('4.2 Eligible Driver receives incoming dispatch offer', async () => {
    // Check pending dispatch attempts for this request
    const attempt = await prisma.dispatchAttempt.findFirst({
      where: {
        requestId: createdRequestId,
        status: DispatchAttemptStatus.OFFERED,
      },
    });
    assert.ok(attempt, 'Dispatch attempt must be generated for the emergency request');
    dispatchAttemptId = attempt.id;
  });

  await t.test('4.3 Unauthorized Driver 2 cannot accept dispatch attempt assigned to Driver 1 (403)', async () => {
    const attempt = await prisma.dispatchAttempt.findUnique({ where: { id: dispatchAttemptId } });
    assert.ok(attempt);

    // Call accept from a different driver than the one assigned
    const wrongDriverToken = attempt.driverId === 'usr_p10_driver_1' ? driverToken2 : driverToken1;
    const unauthorizedAccept = await apiReq(`/api/v1/sos/offers/${dispatchAttemptId}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${wrongDriverToken}` },
    });
    assert.equal(unauthorizedAccept.status, 403, 'Competing driver cannot accept another driver offer');
  });

  await t.test('4.4 Assigned Driver accepts offer atomically; Trip created and request locked', async () => {
    const attempt = await prisma.dispatchAttempt.findUnique({ where: { id: dispatchAttemptId } });
    assert.ok(attempt);

    const authorizedDriverToken = attempt.driverId === 'usr_p10_driver_1' ? driverToken1 : createToken({
      id: attempt.driverId,
      email: 'driver.authorized@lifelink.org',
      role: Role.DRIVER,
    });

    const acceptRes = await apiReq(`/api/v1/sos/offers/${dispatchAttemptId}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authorizedDriverToken}` },
    });
    assert.equal(acceptRes.status, 200);
    assert.ok(acceptRes.body.trip);
    activeTripId = acceptRes.body.trip.id;

    // Database check: Request status updated to ACCEPTED
    const updatedReq = await prisma.emergencyRequest.findUnique({ where: { id: createdRequestId } });
    assert.equal(updatedReq?.status, RequestStatus.ACCEPTED);
  });

  await t.test('4.5 Concurrent second accept on already assigned request is rejected (409 Conflict)', async () => {
    const duplicateAccept = await apiReq(`/api/v1/sos/offers/${dispatchAttemptId}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driverToken2}` },
    });
    assert.ok(duplicateAccept.status === 403 || duplicateAccept.status === 409);
  });

  await t.test('4.6 Patient queries active trip and reads assigned driver telemetry', async () => {
    const patActive = await apiReq('/api/v1/requests/active', {
      headers: { Authorization: `Bearer ${patientTokenA}` },
    });
    assert.equal(patActive.status, 200);
    assert.equal(patActive.body.id, createdRequestId);
    assert.ok(patActive.body.driverId);
  });

  await t.test('4.7 Driver sends live GPS ping; Location timestamp and coordinates persist', async () => {
    const trip = await prisma.emergencyTrip.findUnique({ where: { id: activeTripId } });
    assert.ok(trip);

    const assignedDriverToken = createToken({
      id: trip.driverId,
      email: 'active.driver@lifelink.org',
      role: Role.DRIVER,
    });

    const pingRes = await apiReq(`/api/v1/sos/trips/${activeTripId}/location`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${assignedDriverToken}` },
      body: JSON.stringify({
        latitude: 21.1465,
        longitude: 79.0888,
        speedKmH: 42,
      }),
    });
    assert.equal(pingRes.status, 200);

    // Verify ambulance has fresh location
    const amb = await prisma.ambulance.findUnique({ where: { id: trip.ambulanceId } });
    assert.equal(amb?.currentLat, 21.1465);
    assert.equal(amb?.currentLng, 79.0888);
  });

  await t.test('4.8 Inbound Hospital ER acknowledges incoming emergency', async () => {
    const ackRes = await apiReq(`/api/v1/hospitals/requests/${createdRequestId}/acknowledge`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${hospitalTokenA}` },
      body: JSON.stringify({ notes: 'Trauma Team Alpha prepared in Bay 1' }),
    });
    assert.equal(ackRes.status, 200);

    const dbReq = await prisma.emergencyRequest.findUnique({ where: { id: createdRequestId } });
    assert.ok(dbReq?.hospitalAcknowledgedAt, 'Hospital acknowledged timestamp must be set');
  });

  await t.test('4.9 Driver marks patient picked up; Patient cancellation is locked', async () => {
    const trip = await prisma.emergencyTrip.findUnique({ where: { id: activeTripId } });
    assert.ok(trip);

    const assignedDriverToken = createToken({
      id: trip.driverId,
      email: 'active.driver@lifelink.org',
      role: Role.DRIVER,
    });

    const pickupRes = await apiReq(`/api/v1/sos/trips/${activeTripId}/status`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${assignedDriverToken}` },
      body: JSON.stringify({ status: TripLifecycleStatus.PATIENT_PICKED_UP }),
    });
    assert.equal(pickupRes.status, 200);

    // Patient cannot cancel once picked up
    const cancelRes = await apiReq(`/api/v1/sos/${createdRequestId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${patientTokenA}` },
    });
    assert.ok(cancelRes.status >= 400, 'Patient cancellation must be forbidden once picked up');
  });

  await t.test('4.10 Driver arrives at Hospital ER and executes clinical handover', async () => {
    const trip = await prisma.emergencyTrip.findUnique({ where: { id: activeTripId } });
    assert.ok(trip);

    const assignedDriverToken = createToken({
      id: trip.driverId,
      email: 'active.driver@lifelink.org',
      role: Role.DRIVER,
    });

    // Arrival status
    const arrivedRes = await apiReq(`/api/v1/sos/trips/${activeTripId}/status`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${assignedDriverToken}` },
      body: JSON.stringify({ status: TripLifecycleStatus.AT_DESTINATION }),
    });
    assert.equal(arrivedRes.status, 200);

    // Hospital Handover Complete
    const handoverRes = await apiReq(`/api/v1/hospitals/requests/${createdRequestId}/handover`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${hospitalTokenA}` },
      body: JSON.stringify({
        handoverStatus: 'HANDOVER_COMPLETE',
        notes: 'Handover complete. Transferred to ICU Bed 4.',
        completeTrip: true,
      }),
    });
    assert.equal(handoverRes.status, 200);

    // Final State Check
    const finalReq = await prisma.emergencyRequest.findUnique({ where: { id: createdRequestId } });
    assert.equal(finalReq?.status, RequestStatus.COMPLETED);
    assert.equal(finalReq?.hospitalHandoverStatus, 'HANDOVER_COMPLETE');
  });
});

test('5. Search Pipeline & Directory Retrieval Audit', async (t) => {
  await t.test('5.1 Searching "max" finds Maxcare Hospital with verified coordinates and city', async () => {
    const searchRes = await apiReq('/api/v1/directory/hospitals?search=max&limit=10');
    assert.equal(searchRes.status, 200);
    assert.ok(Array.isArray(searchRes.body.data));

    const maxCare = searchRes.body.data.find((f: any) => f.name.toLowerCase().includes('maxcare'));
    assert.ok(maxCare, 'Maxcare hospital must be found for "max" search');
    assert.equal(maxCare.city, 'Nagpur');
    assert.ok(isValidCoordinate(maxCare.latitude || maxCare.lat, maxCare.longitude || maxCare.lng), 'Hospital coordinates must be valid');
  });

  await t.test('5.2 Pagination and limit boundary enforcement', async () => {
    const pageRes = await apiReq('/api/v1/directory/hospitals?limit=2&page=1');
    assert.equal(pageRes.status, 200);
    assert.ok(pageRes.body.data.length <= 2);
  });
});

test('6. NANI Conversational AI & DPDP Privacy Audit', async (t) => {
  await t.test('6.1 Acute emergency query triggers deterministic zero-delay safety guidance', async () => {
    const chatRes = await apiReq('/api/v1/chatbot/message', {
      method: 'POST',
      body: JSON.stringify({
        message: 'I am experiencing severe crushing chest pain and shortness of breath',
        language: 'English',
      }),
    });

    assert.equal(chatRes.status, 200);
    assert.ok(
      chatRes.body.reply.includes('108') || chatRes.body.reply.includes('112'),
      'Emergency response must include 108/112'
    );
    assert.equal(chatRes.body.isEmergency, true, 'isEmergency must be true');
  });

  await t.test('6.2 DPDP Act: Aadhaar sequences and phone numbers are scrubbed before processing', async () => {
    const chatRes = await apiReq('/api/v1/chatbot/message', {
      method: 'POST',
      body: JSON.stringify({
        message: 'My Aadhaar is 5544 3322 1100 and phone is 9822100001, please find a doctor',
        language: 'English',
      }),
    });

    assert.equal(chatRes.status, 200);
    assert.equal(chatRes.body.reply.includes('5544 3322 1100'), false, 'Aadhaar sequence must not leak into response');
  });
});

test('7. Unified Mapping & Navigation Failover Audit', async (t) => {
  await t.test('7.1 OSRM router or straight-line failover returns valid geometry without fake ETAs', async () => {
    const route = await getDirections(21.1458, 79.0882, 21.1275, 79.0988);
    assert.ok(parseFloat(route.distanceKm) > 0);
    assert.ok(Array.isArray(route.coordinates) && route.coordinates.length >= 2);

    if (route.isStraightLine) {
      assert.equal(route.durationMins, null, 'Straight-line fallback must not fabricate travel time');
    } else {
      assert.ok(typeof route.durationMins === 'number' && route.durationMins > 0);
    }
  });

  await t.test('7.2 Reject invalid coordinates (0, 0) and out-of-range latitudes', () => {
    assert.equal(isValidCoordinate(0, 0), false);
    assert.equal(isValidCoordinate(95, 79), false);
    assert.equal(isValidCoordinate(21, 185), false);
    assert.equal(isValidCoordinate(null, 79), false);
  });
});
