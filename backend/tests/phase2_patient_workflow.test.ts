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
  TripType,
} from '@prisma/client';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { generateTokens } from '../src/services/tokenService';

let server: http.Server;
let baseUrl: string;
let patientId: string;
let patientToken: string;
let partnerHospitalId: string;
let publicHospitalId: string;
let partnerDoctorId: string;
let publicDoctorId: string;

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

  const passwordHash = bcrypt.hashSync('Phase2StrongPass!@#', 10);

  const patient = await prisma.user.create({
    data: {
      name: 'Phase 2 Patient',
      email: 'patient.phase2@lifelink.test',
      phone: '+919822001122',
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

  // Create Driver + Operational Verified Ambulance
  const driverUser = await prisma.user.create({
    data: {
      name: 'Phase 2 Verified Driver',
      email: 'driver.phase2@lifelink.test',
      phone: '+919822003344',
      passwordHash,
      role: Role.DRIVER,
      isActive: true,
    },
  });

  const partnerAdmin = await prisma.user.create({
    data: {
      name: 'Max Admin Phase 2',
      email: 'admin.max.p2@lifelink.test',
      phone: '+919822009988',
      passwordHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });

  const partnerHospital = await prisma.hospital.create({
    data: {
      name: 'Max Care Nagpur Phase 2',
      address: 'Mankapur Ring Road, Nagpur',
      locality: 'Mankapur',
      city: 'Nagpur',
      state: 'Maharashtra',
      contactNumber: '+917126660000',
      lat: 21.1965,
      lng: 79.0805,
      adminUserId: partnerAdmin.id,
      verificationState: VerificationState.VERIFIED,
      sourceUrl: 'https://lifelink.local/partner/max',
      isDemo: false,
    },
  });
  partnerHospitalId = partnerHospital.id;

  const publicAdmin = await prisma.user.create({
    data: {
      name: 'Mayo Admin Phase 2',
      email: 'admin.mayo.p2@lifelink.test',
      phone: '+919822009977',
      passwordHash,
      role: Role.ADMIN_HOSPITAL,
      isActive: true,
    },
  });

  const publicHospital = await prisma.hospital.create({
    data: {
      name: 'IGGMC Mayo Nagpur Public',
      address: 'Mayo Chowk, Central Avenue, Nagpur',
      locality: 'Central Avenue',
      city: 'Nagpur',
      state: 'Maharashtra',
      contactNumber: '+917122725274',
      lat: 21.1534,
      lng: 79.0984,
      adminUserId: publicAdmin.id,
      verificationState: VerificationState.VERIFIED,
      sourceUrl: 'https://iggmc.org',
      isDemo: false,
    },
  });
  publicHospitalId = publicHospital.id;

  const dp = await prisma.driverProfile.create({
    data: {
      userId: driverUser.id,
      licenseNumber: 'MH31-2026-P2',
      licenseExpiry: new Date(Date.now() + 365 * 86400 * 1000),
      verificationState: VerificationState.VERIFIED,
      organizationType: 'HOSPITAL',
      membershipStatus: 'APPROVED',
      isDispatchEligible: true,
      hospitalId: partnerHospitalId,
      isDemo: false,
    },
  });

  const amb = await prisma.ambulance.create({
    data: {
      vehicleNumber: 'MH-31-LL-2002',
      ambulanceType: AmbulanceType.BASIC_LIFE_SUPPORT,
      driverId: driverUser.id,
      hospitalId: partnerHospitalId,
      isAvailable: true,
      verificationState: VerificationState.VERIFIED,
      maintenanceStatus: 'OPERATIONAL',
      currentLat: 21.150,
      currentLng: 79.090,
      isDemo: false,
    },
  });

  await prisma.driverVehicleAssignment.create({
    data: {
      driverId: dp.id,
      ambulanceId: amb.id,
      isCurrent: true,
    },
  });

  await prisma.directoryFacility.create({
    data: {
      id: publicHospitalId,
      name: 'IGGMC Mayo Nagpur Public',
      recordType: 'HOSPITAL',
      facilityType: 'HOSPITAL',
      recordStatus: 'ACTIVE',
      ownership: 'GOVERNMENT',
      contactNumber: '+917122725274',
      address: 'Mayo Chowk, Central Avenue, Nagpur',
      locality: 'Central Avenue',
      city: 'Nagpur',
      district: 'Nagpur',
      state: 'Maharashtra',
      lat: 21.1534,
      lng: 79.0984,
      isGeocoded: true,
      isDuplicate: false,
      emergencyServicesClaimed: true,
      linkStatus: 'DIRECTORY_ONLY',
      sourceType: 'OFFICIAL_REGISTRY',
      sourceUrl: 'https://iggmc.org',
      dataProvenance: 'Maharashtra State Public Registry',
      verificationStatus: 'GOVERNMENT_CONFIRMED',
      contactVerificationStatus: 'VERIFIED',
    },
  });

  const partnerDoc = await prisma.doctor.create({
    data: {
      name: 'Dr. Ananya Deshmukh',
      specialization: 'Cardiology',
      qualifications: 'MD, DM Cardiology',
      experienceYears: 14,
      registrationNumber: 'MMC-2014-8821',
      hospitalId: partnerHospitalId,
      verificationStatus: 'VERIFIED_PARTNER',
      bookingEnabled: true,
      sourceUrl: 'https://lifelink.local/doctors/deshmukh',
      isActive: true,
    },
  });
  partnerDoctorId = partnerDoc.id;

  const publicDoc = await prisma.doctor.create({
    data: {
      name: 'Dr. Rajesh Kulkarni',
      specialization: 'General Medicine',
      qualifications: 'MBBS, MD',
      registrationNumber: 'MMC-2010-4410',
      hospitalId: publicHospitalId,
      verificationStatus: 'PUBLIC_DIRECTORY_LISTED',
      bookingEnabled: false,
      sourceUrl: 'https://iggmc.org/faculty',
      isActive: true,
    },
  });
  publicDoctorId = publicDoc.id;
});

test.after(async () => {
  server.close();
});

async function api(path: string, method = 'GET', token?: string, body?: any) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

test('LifeLink Phase 2 — Complete Patient Discovery, Booking & History Flow', async (t) => {
  let standardBookingId = '';

  await t.test('1. Patient Home & Directory discovery search returns real facilities + Haversine distance', async () => {
    const nearby = await api('/api/v1/hospitals/nearby?lat=21.1458&lng=79.0882&radiusKm=35&includeDirectory=true', 'GET', patientToken);
    assert.equal(nearby.status, 200);
    assert.ok(Array.isArray(nearby.data.hospitals) && nearby.data.hospitals.length >= 2);

    const search = await api('/api/v1/directory/search?q=Max&limit=8', 'GET', patientToken);
    assert.equal(search.status, 200);
    assert.ok(search.data.hospitals.some((h: any) => h.id === partnerHospitalId));

    const unified = await api('/api/v1/directory/unified?type=HOSPITAL&district=Nagpur&search=IGGMC', 'GET', patientToken);
    assert.equal(unified.status, 200);
    assert.equal(unified.data.success, true);
    assert.ok(unified.data.data.some((r: any) => r.id === publicHospitalId));
  });

  await t.test('2. Doctor discovery & profile detail enforces verified public listing vs bookable infrastructure', async () => {
    const listRes = await api('/api/v1/doctors?search=Deshmukh&paginated=true', 'GET', patientToken);
    assert.equal(listRes.status, 200);
    assert.ok(Array.isArray(listRes.data.data) && listRes.data.data.length >= 1);

    const partnerDetail = await api(`/api/v1/doctors/${partnerDoctorId}`, 'GET', patientToken);
    assert.equal(partnerDetail.status, 200);
    assert.equal(partnerDetail.data.bookingEnabled, true);
    assert.equal(partnerDetail.data.registrationNumber, 'MMC-2014-8821');

    const publicDetail = await api(`/api/v1/doctors/${publicDoctorId}`, 'GET', patientToken);
    assert.equal(publicDetail.status, 200);
    assert.equal(publicDetail.data.bookingEnabled, false);
    assert.equal(publicDetail.data.verificationStatus, 'PUBLIC_DIRECTORY_LISTED');
  });

  await t.test('3. Structured Standard Ambulance Booking persists destination coordinates & prevents duplicate booking', async () => {
    const createRes = await api('/api/v1/sos/request', 'POST', patientToken, {
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      pickupAddress: 'Sitabuldi Main Road, Nagpur',
      tripType: 'STANDARD',
      hospitalId: partnerHospitalId,
      requiredAmbulanceType: 'BASIC_LIFE_SUPPORT',
      notes: 'Patient needs wheelchair transfer',
      idempotencyKey: `std_test_${Date.now()}`,
    });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.request.tripType, TripType.STANDARD);
    assert.equal(createRes.data.request.hospitalId, partnerHospitalId);
    assert.equal(createRes.data.request.destinationLat, 21.1965);
    assert.equal(createRes.data.request.destinationLng, 79.0805);
    assert.equal(createRes.data.request.destinationAddress, 'Mankapur Ring Road, Nagpur');
    standardBookingId = createRes.data.request.id;

    // Duplicate booking blocked with 409 ACTIVE_REQUEST_EXISTS
    const dupRes = await api('/api/v1/sos/request', 'POST', patientToken, {
      pickupLat: 21.1458,
      pickupLng: 79.0882,
      tripType: 'STANDARD',
      idempotencyKey: `std_dup_${Date.now()}`,
    });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.data.code, 'ACTIVE_REQUEST_EXISTS');
  });

  await t.test('4. Cancelled booking appears in Care History when ?includeAll=true', async () => {
    const cancelRes = await api('/api/v1/requests/cancel', 'POST', patientToken, {
      reason: 'Booked alternate transport',
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.request.status, RequestStatus.CANCELLED);

    const defaultHistory = await api('/api/v1/requests/history', 'GET', patientToken);
    assert.equal(defaultHistory.status, 200);
    assert.equal(defaultHistory.data.some((r: any) => r.id === standardBookingId), false);

    const allHistory = await api('/api/v1/requests/history?includeAll=true', 'GET', patientToken);
    assert.equal(allHistory.status, 200);
    const found = allHistory.data.find((r: any) => r.id === standardBookingId);
    assert.ok(found, 'Cancelled STANDARD ambulance booking must appear in unified care history');
    assert.equal(found.tripType, TripType.STANDARD);
    assert.equal(found.status, RequestStatus.CANCELLED);
  });
});
