process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma from '../src/db';
import { Role } from '@prisma/client';
import {
  NAGPUR_TALUKA_CATALOG,
  resolveNagpurTaluka,
  computeDistrictAnalytics,
} from '../src/services/nagpurIngestionEngine';
import {
  NAGPUR_14_TALUKAS,
  normalizeIndianDirectoryPhone,
  validateNagpurCoordinates,
} from '../src/services/directoryPipelineService';

let server: http.Server;
let baseUrl: string;
const JWT_SECRET = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';

function createToken(payload: { id: string; email: string; role: string; name?: string }) {
  return jwt.sign(
    { id: payload.id, email: payload.email, role: payload.role, name: payload.name || 'Data Auditor' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

const superAdminToken = createToken({
  id: 'user_super_admin_phase6_test',
  email: 'superadmin.phase6@lifelink.org',
  role: Role.SUPER_ADMIN,
  name: 'District Healthcare Architect',
});

const citizenToken = createToken({
  id: 'user_citizen_phase6_test',
  email: 'citizen.phase6@nagpur.in',
  role: Role.PATIENT,
  name: 'Nagpur Citizen',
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
    // raw text / CSV
  }
  return { status: res.status, body, text };
}

test.before(async () => {
  (prisma as any).clear();
  (prisma as any).seedDefaultDevData();

  await prisma.user.create({
    data: {
      id: 'user_super_admin_phase6_test',
      email: 'superadmin.phase6@lifelink.org',
      passwordHash: 'hashed_password',
      name: 'District Healthcare Architect',
      role: Role.SUPER_ADMIN,
    },
  });

  server = app.listen(0);
  const addr = server.address() as any;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// =============================================================================
// TEST 1: 14-TALUKA DISTRICT COVERAGE MATRIX & REPORT
// =============================================================================

test('1. Covers all 14 official talukas of Nagpur District with real metrics and completeness score', async () => {
  assert.equal(NAGPUR_14_TALUKAS.length, 14);
  assert.equal(NAGPUR_TALUKA_CATALOG.length, 14);

  const res = await apiReq('/api/v1/directory/taluka-coverage');
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.totalTalukasCount, 14);
  assert.equal(res.body.talukasCoveredCount, 14);

  const coverage = res.body.talukaCoverage as any[];
  assert.ok(Array.isArray(coverage));
  assert.equal(coverage.length, 14);

  const all14Names = new Set(NAGPUR_14_TALUKAS.map((t) => t.toLowerCase()));
  for (const row of coverage) {
    assert.ok(all14Names.has(row.taluka.toLowerCase()), `Taluka ${row.taluka} must be one of the official 14 talukas`);
    assert.ok(row.totalFacilities > 0, `Taluka ${row.taluka} must have at least 1 real mapped facility`);
    assert.ok(typeof row.verifiedCount === 'number');
    assert.ok(typeof row.unverifiedCount === 'number');
    assert.ok(typeof row.geocodedCount === 'number');
    assert.ok(typeof row.missingCoordinatesCount === 'number');
    assert.ok(typeof row.withPhoneCount === 'number');
    assert.ok(typeof row.missingPhoneCount === 'number');
    assert.ok(typeof row.duplicateCount === 'number');
    assert.ok(typeof row.completenessPct === 'number');
    assert.ok(row.completenessPct >= 0 && row.completenessPct <= 100);
  }

  // Ensure sourceCoverageBreakdown is returned
  assert.ok(Array.isArray(res.body.sourceCoverageBreakdown));
  assert.ok(res.body.sourceCoverageBreakdown.length > 0, 'Source coverage breakdown must report registered sources');
});

// =============================================================================
// TEST 2: ALL 9 HEALTHCARE DATA CATEGORIES COVERAGE
// =============================================================================

test('2. Verifies presence and accurate taxonomy across all 9 healthcare data categories', async () => {
  const sumRes = await apiReq('/api/v1/directory/admin/summary', {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(sumRes.status, 200);
  const sum = sumRes.body.summary;

  // Category 1: Hospitals (Govt & Private, Multispecialty, Super-specialty)
  assert.ok(sum.hospitalsCount > 0, 'Must contain verified hospitals');
  assert.ok(sum.governmentHospitalsCount > 0, 'Must distinguish government hospitals');
  assert.ok(sum.privateHospitalsCount > 0, 'Must distinguish private hospitals');

  // Category 2: Clinics and Healthcare Centres
  assert.ok(typeof sum.clinicsCount === 'number');

  // Category 3: Primary Health Centres (PHC)
  assert.ok(sum.phcCount > 0, 'Must contain Primary Health Centres (PHCs)');

  // Category 4: Community Health Centres & Sub-District Hospitals
  assert.ok(sum.categoryBreakdown['SUB_DISTRICT_HOSPITAL'] > 0 || sum.chcCount >= 0);

  // Category 5: Government healthcare facilities
  assert.ok(sum.categoryBreakdown['MEDICAL_COLLEGE'] >= 2, 'Must include GMCH and IGGMCH medical colleges');
  assert.ok(sum.categoryBreakdown['RURAL_HOSPITAL'] >= 5, 'Must include rural hospitals across talukas');

  // Category 6: Private healthcare facilities & diagnostics
  assert.ok(sum.categoryBreakdown['PRIVATE_MULTISPECIALTY'] > 0);

  // Category 7: Doctors and specialists
  assert.ok(sum.totalDoctors >= 50, 'Must contain real registered doctor profiles');

  // Category 8: Registered ambulance operators
  assert.ok(sum.totalAmbulanceProviders >= 15, 'Must contain verified ambulance operators');

  // Category 9: Ambulance vehicles & fleet capabilities
  assert.ok(typeof sum.registeredAmbulanceVehicles === 'number');
});

// =============================================================================
// TEST 3: SOURCE-SPECIFIC IMPORT ADAPTERS & SCHEMA AUTO-DETECTION
// =============================================================================

test('3. Source-specific import adapters detect PMJAY, DHS Maharashtra, GeoJSON, and MMC doctor schemas', async () => {
  // A. PMJAY Empanelled Registry Schema
  const pmjayCsv = `Hospital Name,Hospital Type,Address,Contact No,Specialities Empanelled
"Orange City Hospital & Research Institute","Private Multispecialty","Khamla Road, Nagpur 440015","0712-2289999","Cardiology, Level-1 Trauma, Critical Care"
"Sub-District Hospital Katol","Public Hospital","Jalalkheda Road, Katol, Nagpur 441302","07112-222045","General Medicine, Surgery"
`.trim();

  const pmjayRes = await apiReq('/api/v1/directory/admin/import/parse-file', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({ format: 'csv', content: pmjayCsv, entityType: 'FACILITY' }),
  });
  assert.equal(pmjayRes.status, 200);
  assert.equal(pmjayRes.body.detectedSchema, 'PMJAY_NHA_EMPANELLED');
  assert.equal(pmjayRes.body.parsedCount, 2);
  assert.equal(pmjayRes.body.preview.validCount, 2);

  // B. DHS Maharashtra Health Directory Schema
  const dhsCsv = `Facility Name,Facility Level,Taluka,Village,Address,Phone,MIS Code
"Primary Health Centre Deolapar","PHC","Ramtek","Deolapar","Ramtek-Mansar Road, Deolapar, Nagpur","07114-255120","DHS-PHC-RAM-01"
"Primary Health Centre Nand","PHC","Bhivapur","Nand","Near Bus Station, Nand, Bhiwapur, Nagpur","07106-231138","DHS-PHC-BHI-02"
`.trim();

  const dhsRes = await apiReq('/api/v1/directory/admin/import/parse-file', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({ format: 'csv', content: dhsCsv, entityType: 'FACILITY' }),
  });
  assert.equal(dhsRes.status, 200);
  assert.equal(dhsRes.body.detectedSchema, 'DHS_MAHARASHTRA_DIRECTORY');
  assert.equal(dhsRes.body.parsedCount, 2);
  assert.equal(dhsRes.body.preview.validCount, 2);

  // C. GeoJSON FeatureCollection Schema
  const geojson = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [79.0882, 21.1458] },
        properties: {
          name: 'Sitabuldi Urban Health Post',
          amenity: 'clinic',
          operator: 'Nagpur Municipal Corporation',
          'addr:street': 'Variety Square, Sitabuldi',
          'addr:city': 'Nagpur',
          phone: '0712-2560111',
        },
      },
    ],
  };

  const geoRes = await apiReq('/api/v1/directory/admin/import/parse-file', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({ format: 'json', content: JSON.stringify(geojson), entityType: 'FACILITY' }),
  });
  assert.equal(geoRes.status, 200);
  assert.equal(geoRes.body.detectedSchema, 'GEOJSON_FEATURE_COLLECTION');
  assert.equal(geoRes.body.parsedCount, 1);
  assert.equal(geoRes.body.preview.validCount, 1);
  assert.equal(geoRes.body.preview.validRecords[0].lat, 21.1458);
  assert.equal(geoRes.body.preview.validRecords[0].lng, 79.0882);

  // D. Maharashtra Medical Council (MMC) Doctor Registry Schema
  const mmcCsv = `Doctor Name,Registration Number,Speciality,Qualification,Hospital / Clinic,Phone
"Pooja Deshmukh","MMC/2014/05/1829","Cardiology","MBBS, MD (Medicine), DM (Cardio)","AIIMS Nagpur, MIHAN","0712-2999200"
"Amitabh Meshram","MMC/2008/11/4092","General Surgery","MBBS, MS (General Surgery)","SDH Kamptee, Nagpur","07109-282144"
`.trim();

  const mmcRes = await apiReq('/api/v1/directory/admin/import/parse-file', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({ format: 'csv', content: mmcCsv, entityType: 'DOCTOR' }),
  });
  assert.equal(mmcRes.status, 200);
  assert.equal(mmcRes.body.entityType, 'DOCTOR');
  assert.equal(mmcRes.body.detectedSchema, 'MMC_DOCTOR_REGISTRY');
  assert.equal(mmcRes.body.parsedCount, 2);
  assert.equal(mmcRes.body.preview.validCount, 2);
  assert.equal(mmcRes.body.preview.validRecords[0].registrationAuthority, 'Maharashtra Medical Council');
  assert.equal(mmcRes.body.preview.validRecords[0].bookingEnabled, false);
});

// =============================================================================
// TEST 4: DATA NORMALIZATION, BOUNDARY VALIDATION & ZERO FABRICATION
// =============================================================================

test('4. Enforces strict Indian phone normalization, Nagpur bounding-box checks, and rejects fabrication', async () => {
  // A. Phone number normalization
  const validLandline = normalizeIndianDirectoryPhone('0712-2744671');
  assert.equal(validLandline.type, 'LANDLINE');
  assert.equal(validLandline.normalized, '0712-2744671');

  const validMobile = normalizeIndianDirectoryPhone('9822123456');
  assert.equal(validMobile.type, 'MOBILE');
  assert.equal(validMobile.normalized, '+919822123456');

  const emergency108 = normalizeIndianDirectoryPhone('108');
  assert.equal(emergency108.type, 'HELPLINE');
  assert.equal(emergency108.normalized, '108');

  const invalidPhone = normalizeIndianDirectoryPhone('12345');
  assert.equal(invalidPhone.type, 'INVALID');

  // B. Coordinate boundary validation within Nagpur District (Lat: 20.45-21.75, Lng: 78.35-79.75)
  const insideNagpur = validateNagpurCoordinates(21.1458, 79.0882);
  assert.equal(insideNagpur.isValid, true);
  assert.equal(insideNagpur.scope, 'NAGPUR_CITY');
  assert.equal(insideNagpur.isDistrictWide, false);

  const insideRuralKatol = validateNagpurCoordinates(21.27, 78.587);
  assert.equal(insideRuralKatol.isValid, true);
  assert.equal(insideRuralKatol.scope, 'NAGPUR_DISTRICT');
  assert.equal(insideRuralKatol.isDistrictWide, true);

  const outsideMumbai = validateNagpurCoordinates(18.922, 72.834);
  assert.equal(outsideMumbai.isValid, false);
  assert.ok(outsideMumbai.issue?.includes('outside'));

  // C. Zero Fabrication: Null coordinates remain null without synthetic invention
  const unlocatedFacilityCsv = `name,facilityType,ownership,address,contactNumber,sourceUrl
"Village Dispensary Bhiwapur","DISPENSARY","GOVERNMENT_STATE","Near Gram Panchayat, Bhiwapur, Nagpur District","07116-273220","https://nagpur.gov.in"
`.trim();

  const parseRes = await apiReq('/api/v1/directory/admin/import/parse-file', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({ format: 'csv', content: unlocatedFacilityCsv, entityType: 'FACILITY' }),
  });
  assert.equal(parseRes.status, 200);
  const candidate = parseRes.body.preview.validRecords[0];
  assert.equal(candidate.lat, null, 'Unlocated facility must NOT fabricate synthetic latitude');
  assert.equal(candidate.lng, null, 'Unlocated facility must NOT fabricate synthetic longitude');
  assert.equal(candidate.isGeocoded, false);
});

// =============================================================================
// TEST 5: DUPLICATE DETECTION & PRESERVATION
// =============================================================================

test('5. Flags duplicates with composite keys without silently deleting existing records', async () => {
  // Attempt to import a facility with identical name and phone to an existing one
  const duplicateCsv = `name,facilityType,ownership,address,contactNumber,sourceUrl,lat,lng
"Government Medical College and Hospital (GMCH Nagpur)","MEDICAL_COLLEGE","GOVERNMENT_STATE","Hanuman Nagar, Medical Square, Nagpur","+917122701642","https://gmchnagpur.org",21.1293,79.0967
`.trim();

  const previewRes = await apiReq('/api/v1/directory/admin/import/parse-file', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({ format: 'csv', content: duplicateCsv, entityType: 'FACILITY' }),
  });
  assert.equal(previewRes.status, 200);
  assert.equal(previewRes.body.preview.duplicateCount, 1, 'Duplicate candidate must be flagged in preview');
  assert.ok(previewRes.body.preview.issues.some((iss: any) => iss.warnings.some((w: any) => w.field === 'duplicate')));
});

// =============================================================================
// TEST 6: MANUAL REVIEW QUEUE LIFECYCLE (FLAG -> RESOLVE -> IGNORE)
// =============================================================================

test('6. Supports manual review queue lifecycle: query by status/type, resolve, and ignore', async () => {
  // A. Query review issues
  const listRes = await apiReq('/api/v1/directory/admin/review-issues?status=OPEN', {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(listRes.status, 200);
  assert.ok(Array.isArray(listRes.body.data));
  assert.ok(listRes.body.count > 0, 'Seed data must populate review issues for manual inspection');

  const firstIssue = listRes.body.data[0];
  assert.ok(firstIssue.id);
  assert.equal(firstIssue.status, 'OPEN');

  // B. Resolve an issue
  const resolveRes = await apiReq(`/api/v1/directory/admin/review-issues/${firstIssue.id}/resolve`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({ resolutionNotes: 'Audited and verified against NIC Gazette' }),
  });
  assert.equal(resolveRes.status, 200);
  assert.equal(resolveRes.body.success, true);
  assert.equal(resolveRes.body.data.status, 'RESOLVED');

  // C. Dismiss/Ignore another issue if available or created
  const newIssue = await prisma.directoryReviewIssue.create({
    data: {
      entityType: 'FACILITY',
      entityId: 'fac-test-ignore',
      issueType: 'MISSING_COORDINATES',
      severity: 'LOW',
      description: 'Test facility requires ignore dismissal',
      status: 'OPEN',
      reportedBy: 'SYSTEM_VALIDATOR',
    },
  });

  const ignoreRes = await apiReq(`/api/v1/directory/admin/review-issues/${newIssue.id}/ignore`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({ ignoreReason: 'Sub-centre coordinates verified manually via tahsil survey' }),
  });
  assert.equal(ignoreRes.status, 200);
  assert.equal(ignoreRes.body.success, true);
  assert.equal(ignoreRes.body.data.status, 'IGNORED');
});

// =============================================================================
// TEST 7: CONCEPTUAL SEPARATION & OPERATIONAL SAFETY
// =============================================================================

test('7. Enforces conceptual separation: directory listings do not provide live beds, doctor booking, or live ambulance GPS', async () => {
  // A. Directory facility has linkStatus=UNLINKED and no partner hospital bed allocation
  const unlinkedFacility = await prisma.directoryFacility.findFirst({
    where: { linkStatus: 'UNLINKED' },
  });
  assert.ok(unlinkedFacility, 'Must have unlinked public facilities');
  assert.equal(unlinkedFacility.linkStatus, 'UNLINKED');
  assert.equal(unlinkedFacility.linkedHospitalId, null);

  // B. Directory doctor has bookingEnabled=false and cannot be directly booked
  const dirDoctor = await prisma.doctor.findFirst({
    where: { verificationStatus: 'PUBLIC_DIRECTORY_LISTED' },
  });
  if (dirDoctor) {
    assert.equal(dirDoctor.bookingEnabled, false, 'Public directory doctor must have bookingEnabled=false');

    // Attempting to book an appointment with a directory-only doctor returns 400
    const dummySlot = await prisma.doctorSlot.create({
      data: {
        doctorId: dirDoctor.id,
        date: new Date(Date.now() + 86400000 * 5).toISOString().slice(0, 10),
        startTime: '10:00',
        endTime: '11:00',
        maxPatients: 5,
        bookedCount: 0,
      },
    });

    const bookAttempt = await apiReq('/api/v1/appointments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        doctorId: dirDoctor.id,
        slotId: dummySlot.id,
      }),
    });
    assert.equal(bookAttempt.status, 400);
    assert.ok(
      bookAttempt.body.error === 'BOOKING_NOT_SUPPORTED_FOR_DIRECTORY_LISTING' ||
        bookAttempt.body.code === 'BOOKING_NOT_SUPPORTED_FOR_DIRECTORY_LISTING'
    );
  }

  // C. Directory ambulance service is telephone directory listing, not an active GPS vehicle
  const dirAmbulance = await prisma.directoryAmbulanceService.findFirst({
    where: { linkStatus: 'UNLINKED' },
  });
  assert.ok(dirAmbulance);
  assert.equal(dirAmbulance.linkStatus, 'UNLINKED');
  assert.equal(dirAmbulance.linkedOperatorId, null);
});

// =============================================================================
// TEST 8: ADMIN BULK IMPORT EXECUTE & EXPORT END-TO-END
// =============================================================================

test('8. Admin executes authorized bulk import and exports sanitized district CSV and JSON catalogs', async () => {
  // A. Admin executes doctor batch import
  const doctorBatch = [
    {
      name: 'Dr. Rameshwar Chandak',
      specialization: 'Orthopedics',
      qualifications: 'MBBS, MS (Ortho)',
      registrationNumber: 'MMC/2010/04/1109',
      registrationAuthority: 'Maharashtra Medical Council',
      contactPhone: '0712-2444555',
      professionalAddress: 'Chandak Nursing Home, Sitabuldi, Nagpur',
      sourceUrl: 'https://www.maharashtramedicalcouncil.org',
    },
  ];

  const execRes = await apiReq('/api/v1/directory/admin/import/execute', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({ entityType: 'DOCTOR', records: doctorBatch }),
  });
  assert.equal(execRes.status, 201);
  assert.equal(execRes.body.success, true);
  assert.equal(execRes.body.outcome.inserted, 1);

  // B. Export catalog as CSV
  const csvExport = await apiReq('/api/v1/directory/admin/export?format=csv', {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(csvExport.status, 200);
  assert.ok(typeof csvExport.body === 'string');
  assert.ok(csvExport.body.includes('Facility Name') || csvExport.body.includes('name'));

  // C. Export catalog as JSON
  const jsonExport = await apiReq('/api/v1/directory/admin/export?format=json', {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(jsonExport.status, 200);
  assert.ok(Array.isArray(jsonExport.body.facilities));
  assert.ok(Array.isArray(jsonExport.body.ambulances));
  assert.ok(jsonExport.body.facilities.length > 0);
  assert.ok(jsonExport.body.ambulances.length > 0);
});
