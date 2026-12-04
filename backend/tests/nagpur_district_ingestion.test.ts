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
import { Role } from '@prisma/client';
import {
  resolveNagpurTaluka,
  parseCsvText,
  exportFacilitiesToCsv,
  upsertFacilityWithDedup,
  computeDistrictAnalytics,
  NAGPUR_TALUKA_CATALOG,
} from '../src/services/nagpurIngestionEngine';
import { executeNaniTool } from '../src/services/naniTools';
import { NAGPUR_14_TALUKAS } from '../src/services/directoryPipelineService';

let server: http.Server;
let baseUrl: string;
const JWT_SECRET = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';

function createToken(payload: { id: string; email: string; role: string; name?: string }) {
  return jwt.sign(
    { id: payload.id, email: payload.email, role: payload.role, name: payload.name || 'Tester' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

const superAdminToken = createToken({
  id: 'user_super_admin_ing_test',
  email: 'superadmin.ingestion@lifelink.org',
  role: Role.SUPER_ADMIN,
  name: 'District Data Director',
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
  await prisma.user.create({
    data: {
      id: 'user_super_admin_ing_test',
      email: 'superadmin.ingestion@lifelink.org',
      passwordHash: 'hashed',
      name: 'District Data Director',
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

test('1. Covers all 14 official talukas of Nagpur District accurately', () => {
  assert.equal(NAGPUR_14_TALUKAS.length, 14);
  assert.equal(NAGPUR_TALUKA_CATALOG.length, 14);

  const expectedSamples: Array<[string, string]> = [
    ['Katol Rural Hospital, Katol', 'Katol'],
    ['PHC Deolapar, Ramtek Road', 'Ramtek'],
    ['Primary Health Centre Kuhi', 'Kuhi'],
    ['Rural Hospital Bhiwapur', 'Bhiwapur'],
    ['Sub District Hospital Kamptee', 'Kamptee'],
    ['Hingna MIDC Clinic, Hingna', 'Hingna'],
    ['GMCH Medical Chowk, Nagpur', 'Nagpur Urban'],
  ];

  for (const [address, expected] of expectedSamples) {
    assert.equal(
      resolveNagpurTaluka({ address }),
      expected,
      `Expected "${address}" to resolve to ${expected}`
    );
  }
});

test('2. Protects VERIFIED facility fields from being downgraded or overwritten by lower-confidence imports', async () => {
  const source = await prisma.dataSource.upsert({
    where: { sourceKey: 'TEST-SRC-1' },
    create: {
      sourceKey: 'TEST-SRC-1',
      sourceName: 'Test OSM Source',
      sourceType: 'OSM_OVERPASS',
      sourceUrl: 'https://overpass-api.de/api/interpreter',
      license: 'ODbL',
      ingestionStatus: 'COMPLETED',
    },
    update: {},
  });

  const existingVerified = await prisma.directoryFacility.create({
    data: {
      name: 'Government Medical College & Hospital, Nagpur',
      facilityType: 'MEDICAL_COLLEGE',
      ownership: 'GOVERNMENT',
      address: 'Medical Chowk, Nagpur',
      locality: 'Medical Chowk',
      tehsil: 'Nagpur Urban',
      district: 'Nagpur',
      city: 'Nagpur',
      lat: 21.1264,
      lng: 79.0972,
      contactNumber: '+917122744671',
      verificationStatus: 'VERIFIED',
      dataConfidence: 'OFFICIAL_REGISTRY_VERIFIED',
      dataSourceId: source.id,
      dataProvenance: 'Official Gazette',
      sourceUrl: 'https://gmchnagpur.org',
      recordStatus: 'ACTIVE',
    },
  });

  const cache: any[] = [existingVerified];
  const outcome = await upsertFacilityWithDedup(
    {
      name: 'Government Medical College & Hospital, Nagpur',
      alternateNames: [],
      facilityType: 'GENERAL_HOSPITAL',
      ownership: 'PRIVATE',
      address: 'Unverified Crowdsourced Note',
      locality: 'Unknown',
      tehsil: 'Nagpur Urban',
      district: 'Nagpur',
      state: 'Maharashtra',
      city: 'Nagpur',
      pincode: null,
      lat: 21.1265,
      lng: 79.0973,
      isGeocoded: true,
      contactNumber: '',
      emergencyPhone: null,
      ambulancePhone: null,
      alternatePhones: [],
      website: null,
      email: null,
      registrationNumber: null,
      specialties: ['General Medicine'],
      emergencyServicesClaimed: false,
      dataSourceId: source.id,
      sourceRecordId: 'osm-999',
      sourceUrl: 'https://overpass-api.de',
      sourceName: 'OpenStreetMap',
      sourceType: 'OSM_OVERPASS',
      license: 'ODbL',
      permittedUsage: 'Open Data',
      verificationStatus: 'IMPORTED_SOURCE_FOUND',
      contactVerificationStatus: 'UNVERIFIED',
      dataConfidence: 'PUBLIC_LISTING',
      coverageGroup: 'NAGPUR_CITY',
    },
    cache,
    'test-actor'
  );

  assert.equal(outcome.action, 'SKIPPED_VERIFIED');
  const reloaded = await prisma.directoryFacility.findUnique({ where: { id: existingVerified.id } });
  assert.equal(reloaded?.verificationStatus, 'VERIFIED');
  assert.equal(reloaded?.ownership, 'GOVERNMENT');
  assert.equal(reloaded?.contactNumber, '+917122744671');
});

test('3. Flags fuzzy duplicate facilities nearby without silently deleting existing record', async () => {
  const source = await prisma.dataSource.findUnique({ where: { sourceKey: 'TEST-SRC-1' } });
  assert.ok(source);

  await prisma.directoryFacility.create({
    data: {
      name: 'Indira Gandhi Govt Dental College, Nagpur',
      facilityType: 'MEDICAL_COLLEGE',
      ownership: 'GOVERNMENT',
      address: 'Central Avenue, Nagpur',
      locality: 'Central Avenue',
      tehsil: 'Nagpur Urban',
      district: 'Nagpur',
      city: 'Nagpur',
      lat: 21.1539,
      lng: 79.0928,
      contactNumber: '+917122728621',
      verificationStatus: 'VERIFIED',
      dataSourceId: source!.id,
      sourceUrl: 'https://iggmc.edu.in',
      recordStatus: 'ACTIVE',
    },
  });

  const cache = await prisma.directoryFacility.findMany({});
  const beforeIssues = (await prisma.directoryReviewIssue.findMany({})).length;

  const outcome = await upsertFacilityWithDedup(
    {
      name: 'Indira Gandhi Govt Dental College Annex, Nagpur',
      alternateNames: [],
      facilityType: 'MEDICAL_COLLEGE',
      ownership: 'GOVERNMENT',
      address: 'Mayo Chowk Road, Nagpur',
      locality: 'Mayo Chowk',
      tehsil: 'Nagpur Urban',
      district: 'Nagpur',
      state: 'Maharashtra',
      city: 'Nagpur',
      pincode: null,
      lat: 21.1541,
      lng: 79.0930,
      isGeocoded: true,
      contactNumber: '',
      emergencyPhone: null,
      ambulancePhone: null,
      alternatePhones: [],
      website: null,
      email: null,
      registrationNumber: null,
      specialties: [],
      emergencyServicesClaimed: true,
      dataSourceId: source!.id,
      sourceRecordId: 'osm-dup-1',
      sourceUrl: 'https://overpass-api.de',
      sourceName: 'OpenStreetMap',
      sourceType: 'OSM_OVERPASS',
      license: 'ODbL',
      permittedUsage: 'Open Data',
      verificationStatus: 'IMPORTED_SOURCE_FOUND',
      contactVerificationStatus: 'UNVERIFIED',
      dataConfidence: 'PUBLIC_LISTING',
      coverageGroup: 'NAGPUR_CITY',
    },
    cache,
    'test-actor'
  );

  assert.equal(outcome.action, 'FLAGGED_DUPLICATE');
  const afterIssues = await prisma.directoryReviewIssue.findMany({});
  assert.equal(afterIssues.length, beforeIssues + 1);
});

test('4. Rural facilities (PHCs, CHCs, Diagnostic Centres) remain queryable without city=Nagpur exclusion & honor coordinate filters', async () => {
  await prisma.directoryFacility.create({
    data: {
      name: 'PHC Sawargaon (Narkhed)',
      facilityType: 'PRIMARY_HEALTH_CENTRE',
      ownership: 'GOVERNMENT',
      address: 'At Post Sawargaon, Taluka Narkhed, Nagpur',
      locality: 'Sawargaon',
      village: 'Sawargaon',
      tehsil: 'Narkhed',
      district: 'Nagpur',
      city: 'Narkhed',
      lat: null,
      lng: null,
      isGeocoded: false,
      contactNumber: '+917105234567',
      verificationStatus: 'IMPORTED_SOURCE_FOUND',
      coverageGroup: 'NAGPUR_DISTRICT_RURAL',
      dataProvenance: 'District NIC Health',
      sourceUrl: 'https://nagpur.gov.in/health/',
      recordStatus: 'ACTIVE',
    },
  });

  await prisma.directoryFacility.create({
    data: {
      name: 'Shree Sai Pathology & Diagnostic Centre Katol',
      facilityType: 'DIAGNOSTIC_LAB',
      ownership: 'PRIVATE',
      address: 'Main Road, Katol, Nagpur',
      locality: 'Katol',
      tehsil: 'Katol',
      district: 'Nagpur',
      city: 'Katol',
      lat: 21.2705,
      lng: 78.5872,
      isGeocoded: true,
      contactNumber: '+919823000111',
      verificationStatus: 'IMPORTED_SOURCE_FOUND',
      coverageGroup: 'NAGPUR_DISTRICT_RURAL',
      dataProvenance: 'OpenStreetMap',
      sourceUrl: 'https://overpass-api.de',
      recordStatus: 'ACTIVE',
    },
  });

  // Rural taluka query must NOT exclude non-'Nagpur' city records
  const narkhedRes = await apiReq('/api/v1/directory/hospitals?tehsil=Narkhed&facilityType=PHC_CHC');
  assert.equal(narkhedRes.status, 200);
  assert.equal(narkhedRes.body.data.length, 1);
  assert.equal(narkhedRes.body.data[0].name, 'PHC Sawargaon (Narkhed)');
  assert.equal(narkhedRes.body.data[0].lat, null);

  // withCoordinatesOnly=true excludes un-geocoded facilities from map pin views
  const mapPinsOnly = await apiReq('/api/v1/directory/hospitals?tehsil=Narkhed&withCoordinatesOnly=true');
  assert.equal(mapPinsOnly.status, 200);
  assert.equal(mapPinsOnly.body.data.length, 0);

  // Diagnostic filter matches diagnostic centres
  const diagRes = await apiReq('/api/v1/directory/hospitals?facilityType=DIAGNOSTIC');
  assert.equal(diagRes.status, 200);
  assert.ok(diagRes.body.data.some((f: any) => f.name.includes('Diagnostic Centre Katol')));
});

test('5. Admin CSV/JSON parse-file, import execution, summary analytics, taluka coverage & export work end-to-end', async () => {
  const csvContent = [
    'name,facilityType,address,locality,tehsil,district,contactNumber,lat,lng',
    'PHC Kondhali,PHC,"Kondhali, Taluka Katol",Kondhali,Katol,Nagpur,07118-245100,21.148,78.685',
  ].join('\n');

  const parsed = parseCsvText(csvContent);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, 'PHC Kondhali');

  const previewRes = await apiReq('/api/v1/directory/admin/import/parse-file', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({ format: 'csv', content: csvContent, entityType: 'FACILITY' }),
  });
  assert.equal(previewRes.status, 200);
  assert.equal(previewRes.body.parsedCount, 1);
  assert.equal(previewRes.body.preview.validCount, 1);

  const execRes = await apiReq('/api/v1/directory/admin/import/execute', {
    method: 'POST',
    headers: { Authorization: `Bearer ${superAdminToken}` },
    body: JSON.stringify({
      entityType: 'FACILITY',
      records: previewRes.body.preview.validRecords,
    }),
  });
  assert.equal(execRes.status, 201);
  assert.equal(execRes.body.outcome.inserted, 1);

  const sumRes = await apiReq('/api/v1/directory/admin/summary', {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(sumRes.status, 200);
  assert.equal(sumRes.body.summary.totalTalukasCount, 14);
  assert.ok(Array.isArray(sumRes.body.summary.talukaCoverage));
  assert.equal(sumRes.body.summary.talukaCoverage.length, 14);

  const csvExport = await apiReq('/api/v1/directory/admin/export?format=csv', {
    headers: { Authorization: `Bearer ${superAdminToken}` },
  });
  assert.equal(csvExport.status, 200);
  assert.ok(csvExport.text.includes('PHC Kondhali'));

  const directCsv = await exportFacilitiesToCsv();
  assert.ok(directCsv.includes('PHC Kondhali'));
  const analytics = await computeDistrictAnalytics();
  assert.ok(analytics.totalFacilities >= 4);
});

test('6. NANI tools return accurate Nagpur district facilities, doctors, and ambulance providers', async () => {
  await (prisma.doctor as any).create({
    data: {
      name: 'Dr. Anjali Deshmukh',
      specialization: 'General Medicine',
      hospitalId: 'phc-test-katol',
      professionalAddress: 'PHC Kondhali, Katol, Nagpur',
      tehsil: 'Katol',
      city: 'Katol',
      district: 'Nagpur',
      isActive: true,
      verificationStatus: 'IMPORTED_SOURCE_FOUND',
      bookingEnabled: false,
      publiclyListedContact: '+917118245100',
    },
  });

  await prisma.directoryAmbulanceService.create({
    data: {
      serviceName: '108 Maharashtra Emergency Medical Service - Ramtek',
      operatorType: 'PUBLIC_EMERGENCY_SERVICE',
      contactNumber: '108',
      address: 'Ramtek RH Campus, Nagpur District',
      locality: 'Ramtek',
      tehsil: 'Ramtek',
      district: 'Nagpur',
      city: 'Ramtek',
      operatingArea: 'Ramtek & Parseoni',
      advertisedServiceTypes: ['BLS', 'ALS'],
      dataProvenance: 'Official MEMS',
      sourceUrl: 'https://nagpur.gov.in',
      verificationStatus: 'VERIFIED',
    },
  });

  const docRes: any = await executeNaniTool('search_doctors', { search: 'Anjali' });
  assert.equal(docRes.success, true);
  assert.equal(docRes.data.doctors[0].name, 'Dr. Anjali Deshmukh');

  const ambRes: any = await executeNaniTool('search_ambulance_providers', { tehsil: 'Ramtek' });
  assert.equal(ambRes.success, true);
  assert.equal(ambRes.data.providers[0].contactNumber, '108');

  const hospRes: any = await executeNaniTool('search_hospitals', { locality: 'Katol' });
  assert.equal(hospRes.success, true);
  assert.ok(hospRes.data.facilities.length >= 1);
});

test('7. Supabase / PostgreSQL DDL + RLS SQL script covers all Nagpur District directory tables', () => {
  const sqlPath = path.resolve(process.cwd(), 'prisma', 'supabase_nagpur_directory_rls.sql');
  assert.ok(fs.existsSync(sqlPath), 'supabase_nagpur_directory_rls.sql must exist');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  for (const table of ['DataSource', 'DirectoryImportLog', 'LiveAmbulanceLocation', 'DirectoryFacility', 'DirectoryAmbulanceService', 'Doctor']) {
    assert.ok(sql.includes(`"${table}"`), `SQL migration must cover ${table}`);
  }
  assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'));
});
