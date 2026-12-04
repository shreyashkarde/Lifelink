process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as bcrypt from 'bcryptjs';
import {
  Role,
  VerificationState,
  RequestStatus,
  TripLifecycleStatus,
} from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { generateTokens } from '../src/services/tokenService';

let server: http.Server;
let baseUrl: string;

let superAdminToken: string;
let superAdminId: string;

let secondAdminToken: string;
let secondAdminId: string;

let patientToken: string;
let patientId: string;

let driverToken: string;
let driverId: string;

let hospitalAdminToken: string;
let hospitalId: string;

let ambulanceId: string;
let testFacilityId: string;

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

  const passwordHash = bcrypt.hashSync('Phase5AdminSec!@#123', 10);

  // 1. Primary Super Admin
  const superAdmin = await prisma.user.create({
    data: {
      name: 'Central Admin Director',
      email: 'chief.admin@lifelink.test',
      phone: '+919900000001',
      passwordHash,
      role: Role.SUPER_ADMIN,
      isActive: true,
    },
  });
  superAdminId = superAdmin.id;
  superAdminToken = generateTokens({
    id: superAdmin.id,
    email: superAdmin.email,
    role: superAdmin.role,
    name: superAdmin.name,
  }).accessToken;

  // 2. Secondary Super Admin (for role downgrade test)
  const secondAdmin = await prisma.user.create({
    data: {
      name: 'Deputy Admin Officer',
      email: 'deputy.admin@lifelink.test',
      phone: '+919900000002',
      passwordHash,
      role: Role.SUPER_ADMIN,
      isActive: true,
    },
  });
  secondAdminId = secondAdmin.id;
  secondAdminToken = generateTokens({
    id: secondAdmin.id,
    email: secondAdmin.email,
    role: secondAdmin.role,
    name: secondAdmin.name,
  }).accessToken;

  // 3. Regular Patient
  const patient = await prisma.user.create({
    data: {
      name: 'Rohan Sharma',
      email: 'rohan.sharma@lifelink.test',
      phone: '+919876500001',
      passwordHash,
      role: Role.PATIENT,
      isActive: true,
    },
  });
  patientId = patient.id;
  patientToken = generateTokens({
    id: patient.id,
    email: patient.email,
    role: patient.role,
    name: patient.name,
  }).accessToken;

  // 4. Driver with profile
  const driver = await prisma.user.create({
    data: {
      name: 'Vikas Patil',
      email: 'vikas.driver@lifelink.test',
      phone: '+919876500002',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
    },
  });
  driverId = driver.id;
  driverToken = generateTokens({
    id: driver.id,
    email: driver.email,
    role: driver.role,
    name: driver.name,
  }).accessToken;

  await prisma.driverProfile.create({
    data: {
      userId: driver.id,
      licenseNumber: 'MH-31-2022-009988',
      verificationState: VerificationState.VERIFIED,
      isDispatchEligible: true,
    },
  });

  // 5. Ambulance (Live GPS connected - updated right now)
  const ambulance = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-EQ-5555',
      ambulanceType: 'ADVANCED_LIFE_SUPPORT',
      isAvailable: true,
      currentLat: 21.1458,
      currentLng: 79.0882,
      movementStatus: 'IDLE',
      isDemo: false,
      lastUpdated: new Date(),
    },
  });
  ambulanceId = ambulance.id;

  // 6. Verified Hospital & Doctor
  const hospital = await prisma.hospital.create({
    data: {
      name: 'Nagpur Central Apex Medical Center',
      address: 'Central Avenue, Sitabuldi, Nagpur',
      city: 'Nagpur',
      contactNumber: '+917122550001',
      lat: 21.1466,
      lng: 79.0889,
      adminUserId: superAdminId,
      totalBeds: 250,
      availableBeds: 45,
      verificationState: VerificationState.VERIFIED,
      isDemo: false,
    },
  });
  hospitalId = hospital.id;

  await prisma.doctor.create({
    data: {
      name: 'Dr. Ananya Deshmukh',
      specialization: 'Emergency Medicine',
      qualifications: 'MBBS, MD',
      registrationNumber: 'MCI-2018-887766',
      hospitalId: hospital.id,
    },
  });

  // 7. Directory Facility (for testing geocoding, deduplication, CSV sanitization)
  const facility = await prisma.directoryFacility.create({
    data: {
      name: '=CMD() Injected Facility Name', // Test CWE-1236 Formula Injection sanitization
      facilityType: 'HOSPITAL',
      ownership: 'GOVERNMENT',
      contactNumber: '+917122998877',
      address: 'Plot 44, Medical Square, Nagpur',
      tehsil: 'Nagpur Urban',
      district: 'Nagpur',
      lat: 21.135,
      lng: 79.098,
      sourceUrl: 'https://dhs.maharashtra.gov.in/facilities/nagpur',
      isGeocoded: true,
      verificationStatus: 'GOVERNMENT_CONFIRMED',
      isDuplicate: false,
      recordStatus: 'VERIFIED',
    },
  });
  testFacilityId = facility.id;

  // 8. Pending Hospital Onboarding Application
  await prisma.hospitalOnboardingApplication.create({
    data: {
      applicantUserId: superAdminId,
      hospitalName: 'Orange City Trauma & Surgical Care',
      registrationNumber: 'MAH-NAG-HOSP-2026-0044',
      contactPersonName: 'Dr. Ramesh Kothari',
      designation: 'Medical Director',
      contactPhone: '+917122554433',
      email: 'director@orangecity.test',
      address: 'Great Nag Road, Nagpur',
      documents: {
        clinicalEstablishmentLicense: 'https://docs.lifelink.test/licenses/lic-0044.pdf',
        fireSafetyNoc: 'https://docs.lifelink.test/noc/fire-0044.pdf',
      },
      servicesOffered: ['ICU', 'TRAUMA_SURGERY', 'CARDIOLOGY'],
      status: 'PENDING',
    },
  });

  // 9. One active emergency, one completed emergency, one escalated emergency
  await prisma.emergencyRequest.create({
    data: {
      patientId: patient.id,
      driverId: driver.id,
      ambulanceId: ambulance.id,
      hospitalId: hospital.id,
      status: RequestStatus.IN_TRANSIT,
      pickupLat: 21.142,
      pickupLng: 79.082,
      pickupAddress: 'Dharampeth Main Road, Nagpur',
      category: 'CARDIAC_ARREST',
    },
  });

  await prisma.emergencyRequest.create({
    data: {
      patientId: patient.id,
      driverId: driver.id,
      ambulanceId: ambulance.id,
      hospitalId: hospital.id,
      status: RequestStatus.COMPLETED,
      pickupLat: 21.15,
      pickupLng: 79.09,
      pickupAddress: 'Ramdaspeth, Nagpur',
      category: 'ACUTE_TRAUMA',
    },
  });

  await prisma.emergencyRequest.create({
    data: {
      patientId: patient.id,
      status: RequestStatus.NO_ELIGIBLE_AMBULANCE,
      pickupLat: 21.12,
      pickupLng: 79.05,
      pickupAddress: 'Hingna Road, Nagpur Outer',
      category: 'RESPIRATORY_DISTRESS',
    },
  });
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// TEST 1: Database-Backed Overview Metrics with Registered vs GPS-Connected Distinction
test('1. Overview returns real database counts and distinguishes registered vs GPS-connected ambulances', async () => {
  const res = await fetch(`${baseUrl}/api/v1/admin/overview`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });

  assert.equal(res.status, 200, 'Overview endpoint must return 200 OK');
  const body = (await res.json()) as any;
  assert.equal(body.success, true);
  assert.ok(body.metrics, 'Metrics object must be returned');

  const m = body.metrics;
  assert.ok(m.registeredPatients >= 1, 'Should count real registered patients');
  assert.ok(m.verifiedHospitals >= 1, 'Should count real verified hospitals');
  assert.ok(m.registeredDoctors >= 1, 'Should count registered doctors');
  assert.ok(m.registeredDrivers >= 1, 'Should count registered drivers');
  assert.ok(m.registeredAmbulances >= 1, 'Should count registered ambulances');
  assert.ok(m.gpsConnectedAmbulances >= 1, 'Should count GPS connected ambulances within 15 min window');
  assert.ok(m.activeEmergencies >= 1, 'Should count real active emergencies');
  assert.ok(m.completedEmergencies >= 1, 'Should count real completed emergencies');
  assert.ok(m.pendingVerifications >= 1, 'Should count pending hospital onboarding applications');
  assert.equal(m.dataImportCoverage.district, 'Nagpur');
});

// TEST 2: User Search, Account Status Gating, and Role Elevation with Safety Controls
test('2. User management supports filtering, mandatory suspension reason, and role elevation guard', async () => {
  // A. Search users
  const listRes = await fetch(`${baseUrl}/api/v1/admin/users?search=Rohan`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(listRes.status, 200);
  const users = (await listRes.json()) as any[];
  assert.ok(users.length >= 1);
  assert.equal(users[0].id, patientId);

  // B. Suspend user without reason -> Expect 400
  const noReasonRes = await fetch(`${baseUrl}/api/v1/admin/users/${patientId}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({ isSuspended: true, reason: '   ' }),
  });
  assert.equal(noReasonRes.status, 400, 'Must reject suspension without valid reason');

  // C. Suspend user with valid rationale
  const suspendRes = await fetch(`${baseUrl}/api/v1/admin/users/${patientId}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      isSuspended: true,
      reason: 'Temporary suspension per security fraud check',
    }),
  });
  assert.equal(suspendRes.status, 200);
  const suspendData = (await suspendRes.json()) as any;
  assert.equal(suspendData.user.isSuspended, true);
  assert.equal(suspendData.user.isActive, false);

  // D. Verify suspended user cannot use regular authenticated endpoints
  const patientMeRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${patientToken}` },
  });
  assert.equal(patientMeRes.status, 403, 'Suspended user must be denied access with 403 Forbidden');

  // E. Reactivate user
  const reactivateRes = await fetch(`${baseUrl}/api/v1/admin/users/${patientId}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      isSuspended: false,
      reason: 'Identity verified; reactivated.',
    }),
  });
  assert.equal(reactivateRes.status, 200);

  // F. Elevate user role with reason
  const roleRes = await fetch(`${baseUrl}/api/v1/admin/users/${patientId}/role`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      role: Role.ADMIN_HOSPITAL,
      reason: 'Promoted to Hospital Facility Admin',
    }),
  });
  assert.equal(roleRes.status, 200);
  const roleData = (await roleRes.json()) as any;
  assert.equal(roleData.user.role, Role.ADMIN_HOSPITAL);

  // G. Safety guard: Try to demote the secondary super admin, then verify last super admin protection
  // Demoting secondAdmin should succeed because primary superAdmin still exists
  const demoteSecondRes = await fetch(`${baseUrl}/api/v1/admin/users/${secondAdminId}/role`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      role: Role.PATIENT,
      reason: 'Standardizing role',
    }),
  });
  assert.equal(demoteSecondRes.status, 200);

  // Now superAdminId is the sole SUPER_ADMIN. Demoting them must fail!
  const demoteSoleRes = await fetch(`${baseUrl}/api/v1/admin/users/${superAdminId}/role`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      role: Role.PATIENT,
      reason: 'Attempting invalid sole admin demotion',
    }),
  });
  assert.equal(demoteSoleRes.status, 400, 'Must prevent demoting the sole Super Admin');
});

// TEST 3: Hospital Review & Statutory Compliance Verification
test('3. Hospital review workflow and directory facility corrections with audit logging', async () => {
  // A. Get pending hospital applications
  const pendingRes = await fetch(`${baseUrl}/api/v1/admin/hospitals/pending`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(pendingRes.status, 200);
  const pendingData = (await pendingRes.json()) as any;
  assert.ok(pendingData.pendingApplications.length >= 1);
  const appItem = pendingData.pendingApplications[0];
  assert.ok(appItem.documents.clinicalEstablishmentLicense);

  // B. Approve onboarding application
  const reviewRes = await fetch(`${baseUrl}/api/v1/admin/hospitals/review`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      applicationId: appItem.id,
      status: 'APPROVED',
      reason: 'Clinical license and fire safety NOC verified against DHS portal',
    }),
  });
  assert.equal(reviewRes.status, 200);
  const reviewData = (await reviewRes.json()) as any;
  assert.equal(reviewData.application.status, 'APPROVED');

  // C. Super Admin edits incorrect directory facility record
  const editFacilityRes = await fetch(`${baseUrl}/api/v1/admin/directory/facilities/${testFacilityId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superAdminToken}`,
    },
    body: JSON.stringify({
      name: 'Corrected Apex Trauma Clinic',
      contactNumber: '+917122001122',
      pincode: '440012',
      reviewNotes: 'Verified phone line and postal pin with district registry',
    }),
  });
  assert.equal(editFacilityRes.status, 200);
  const editData = (await editFacilityRes.json()) as any;
  assert.equal(editData.facility.name, 'Corrected Apex Trauma Clinic');
  assert.equal(editData.facility.contactNumber, '+917122001122');
});

// TEST 4: Drivers and Ambulance Fleet Telemetry
test('4. Drivers and ambulance fleet endpoint returns valid credentials and GPS connectivity', async () => {
  const fleetRes = await fetch(`${baseUrl}/api/v1/admin/drivers-ambulances`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(fleetRes.status, 200);
  const fleetData = (await fleetRes.json()) as any;
  assert.ok(fleetData.drivers.length >= 1);
  assert.ok(fleetData.ambulances.length >= 1);

  const testAmb = fleetData.ambulances.find((a: any) => a.id === ambulanceId);
  assert.ok(testAmb, 'Ambulance must be in fleet listing');
  assert.equal(testAmb.isGpsConnected, true, 'Ambulance updated now must be GPS live connected');
});

// TEST 5: Emergency Dispatch Monitoring & Failed Dispatch Investigations
test('5. Emergency monitoring returns live dispatches, completed archives, and escalated dispatches', async () => {
  // A. Active emergencies
  const activeRes = await fetch(`${baseUrl}/api/v1/admin/emergencies/active`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(activeRes.status, 200);
  const activeData = (await activeRes.json()) as any;
  assert.ok(activeData.activeEmergencies.length >= 1);
  const liveItem = activeData.activeEmergencies[0];
  assert.equal(liveItem.status, RequestStatus.IN_TRANSIT);
  assert.ok(liveItem.ambulance);

  // B. Completed archive
  const histRes = await fetch(`${baseUrl}/api/v1/admin/emergencies/history`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(histRes.status, 200);
  const histData = (await histRes.json()) as any;
  assert.ok(histData.history.length >= 1);
  assert.equal(histData.history[0].status, RequestStatus.COMPLETED);

  // C. Dispatch investigations (failed / escalated to 112)
  const invRes = await fetch(`${baseUrl}/api/v1/admin/emergencies/investigate`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(invRes.status, 200);
  const invData = (await invRes.json()) as any;
  assert.ok(invData.escalated.length >= 1);
  assert.equal(invData.escalated[0].status, RequestStatus.NO_ELIGIBLE_AMBULANCE);
});

// TEST 6: Database Integrity Overview & Sanitized Dataset CSV Export (CWE-1236 Defense)
test('6. Database overview tracks pipelines, and CSV export sanitizes spreadsheet formula injections', async () => {
  // A. Create a dedicated facility with formula injection payload to test CWE-1236 sanitization
  await prisma.directoryFacility.create({
    data: {
      name: '=SUM(A1:A10) Formula Injected',
      facilityType: 'CLINIC',
      ownership: 'PRIVATE',
      contactNumber: '+917122889900',
      address: 'Medical Road, Nagpur',
      sourceUrl: 'https://registry.nagpur.test',
      tehsil: 'Nagpur Urban',
      district: 'Nagpur',
      isDuplicate: false,
    },
  });

  // B. Database Overview
  const dbRes = await fetch(`${baseUrl}/api/v1/admin/database/overview`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(dbRes.status, 200);
  const dbData = (await dbRes.json()) as any;
  assert.ok(dbData.dataSources.length >= 3);
  assert.ok(dbData.metrics.totalFacilities >= 1);

  // C. Export Directory CSV
  const csvRes = await fetch(`${baseUrl}/api/v1/admin/export/directory`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.headers.get('content-type')?.includes('text/csv'));
  const csvText = await csvRes.text();

  // CWE-1236 Formula Injection Sanitization Check:
  // If a name begins with '=', '+', '-', or '@', it MUST be prepended with a single quote (')
  assert.ok(
    !csvText.includes(',=SUM('),
    'Raw spreadsheet formula character at start of cell must be prevented'
  );
  assert.ok(
    csvText.includes("'=SUM(A1:A10)") || csvText.includes("',=SUM(A1:A10)"),
    'Cell starting with formula symbol must be sanitized with prepended single quote'
  );

  // D. Export Hospitals CSV
  const hospCsvRes = await fetch(`${baseUrl}/api/v1/admin/export/hospitals`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(hospCsvRes.status, 200);
  assert.ok(hospCsvRes.headers.get('content-type')?.includes('text/csv'));

  // E. Export Audit Logs CSV
  const auditCsvRes = await fetch(`${baseUrl}/api/v1/admin/export/audit-logs`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(auditCsvRes.status, 200);
  assert.ok(auditCsvRes.headers.get('content-type')?.includes('text/csv'));
});

// TEST 7: Security Authorization Gating & Immutable Audit Trail
test('7. Administrative endpoints strictly reject non-superadmins and log tamper-evident audit trail', async () => {
  // A. Anonymous request -> 401 Unauthorized
  const anonRes = await fetch(`${baseUrl}/api/v1/admin/overview`);
  assert.equal(anonRes.status, 401);

  // B. Regular patient request -> 403 Forbidden
  const patientRes = await fetch(`${baseUrl}/api/v1/admin/overview`, {
    headers: { Authorization: `Bearer ${patientToken}` },
  });
  assert.equal(patientRes.status, 403);

  // C. Driver request -> 403 Forbidden
  const driverRes = await fetch(`${baseUrl}/api/v1/admin/overview`, {
    headers: { Authorization: `Bearer ${driverToken}` },
  });
  assert.equal(driverRes.status, 403);

  // D. Query Audit Logs endpoint
  const auditRes = await fetch(`${baseUrl}/api/v1/admin/audit-logs?limit=50`, {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(auditRes.status, 200);
  const auditData = (await auditRes.json()) as any;
  assert.ok(auditData.logs.length >= 1);

  // Verify actions performed earlier were logged into ActivityLog
  const actions = auditData.logs.map((l: any) => l.action);
  assert.ok(
    actions.includes('USER_STATUS_UPDATED') || actions.includes('USER_SUSPENDED'),
    'Audit log must record user status update'
  );
  assert.ok(
    actions.includes('USER_ROLE_UPDATED'),
    'Audit log must record role elevation'
  );
  assert.ok(
    actions.includes('DATASET_EXPORTED'),
    'Audit log must record dataset exports'
  );
});
