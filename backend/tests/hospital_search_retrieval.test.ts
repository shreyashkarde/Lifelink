process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_for_hospital_search_retrieval_2026_super_secure';
process.env.TEST_DB_CONNECTED = 'true';

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import fs from 'fs';
import path from 'path';
import app from '../src/app';
import prisma from '../src/db';
import { generateTokens } from '../src/services/tokenService';
import { Role } from '@prisma/client';
import { executeNaniTool } from '../src/services/naniTools';
import { normalizeHospitalSearchQuery } from '../src/services/hospitalSearchService';

let server: http.Server;
let baseUrl: string;
let patientUser: any;
let patientToken: string;

async function jsonGet(urlPath: string, headers: Record<string, string> = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, { headers });
  const body = (await res.json()) as any;
  return { status: res.status, body };
}

before(async () => {
  (prisma as any).clear();
  (prisma as any).seedDefaultDevData();

  // Seed representative imported + verified records mirroring the 921 Nagpur district store
  const now = new Date();
  await prisma.directoryFacility.create({
    data: {
      id: 'fac-test-maxcare',
      name: 'Maxcare Hospital',
      facilityType: 'HOSPITAL',
      categoryLabel: 'Multispeciality Hospital',
      ownership: 'PRIVATE',
      district: 'Nagpur',
      state: 'Maharashtra',
      tehsil: 'Nagpur Urban',
      city: 'Nagpur',
      locality: 'Dhantoli',
      address: 'Humpyard Road, Dhantoli, Nagpur 440012',
      latitude: 21.1325,
      longitude: 79.0802,
      phone: '0712-2420000',
      emergencyServicesClaimed: true,
      verificationStatus: 'IMPORTED_SOURCE_FOUND',
      sourceDataset: 'osm-nagpur-district',
      sourceVerified: true,
      isDuplicate: false,
      specialtiesList: ['General Medicine', 'Emergency Medicine'],
      createdAt: now,
      updatedAt: now,
    } as any,
  });

  await prisma.directoryFacility.create({
    data: {
      id: 'fac-test-gmc-nagpur',
      name: 'Government Medical College & Hospital (GMCH), Nagpur',
      alternateNames: ['GMC Nagpur', 'GMCH', 'Medical College Nagpur'],
      facilityType: 'GOVERNMENT_HOSPITAL',
      categoryLabel: 'Tertiary Government Medical College & Hospital',
      ownership: 'GOVERNMENT',
      district: 'Nagpur',
      state: 'Maharashtra',
      tehsil: 'Nagpur Urban',
      city: 'Nagpur',
      locality: 'Medical Square',
      address: 'Hanuman Nagar, Medical Square, Nagpur 440003',
      latitude: 21.1268,
      longitude: 79.0972,
      phone: '0712-2743588',
      emergencyServicesClaimed: true,
      verificationStatus: 'VERIFIED',
      sourceDataset: 'official-gov',
      sourceVerified: true,
      isDuplicate: false,
      specialtiesList: ['Cardiology', 'Trauma & Emergency', 'General Medicine'],
      createdAt: now,
      updatedAt: now,
    } as any,
  });

  await prisma.directoryFacility.create({
    data: {
      id: 'fac-test-aiims-nagpur',
      name: 'AIIMS Nagpur (All India Institute of Medical Sciences)',
      alternateNames: ['AIIMS MIHAN'],
      facilityType: 'GOVERNMENT_HOSPITAL',
      categoryLabel: 'Institute of National Importance',
      ownership: 'GOVERNMENT',
      district: 'Nagpur',
      state: 'Maharashtra',
      tehsil: 'Nagpur Rural',
      city: 'Nagpur',
      locality: 'MIHAN / Jamtha',
      address: 'Plot No. 2, Sector 20, MIHAN, Nagpur 441108',
      latitude: 21.0442,
      longitude: 79.0448,
      phone: '07103-295700',
      emergencyServicesClaimed: true,
      verificationStatus: 'VERIFIED',
      sourceDataset: 'official-gov',
      sourceVerified: true,
      isDuplicate: false,
      specialtiesList: ['Cardiology', 'Neurology', 'Trauma & Emergency'],
      createdAt: now,
      updatedAt: now,
    } as any,
  });

  await prisma.directoryFacility.create({
    data: {
      id: 'fac-test-kingsway',
      name: 'Kingsway Hospitals, Nagpur',
      alternateNames: ['Spanv Medisearch Lifesciences'],
      facilityType: 'PRIVATE_HOSPITAL',
      categoryLabel: 'Super Speciality Hospital',
      ownership: 'PRIVATE',
      district: 'Nagpur',
      state: 'Maharashtra',
      tehsil: 'Nagpur Urban',
      city: 'Nagpur',
      locality: 'Kingsway / Kasturchand Park',
      address: '44, Parwana Bhavan, Kingsway Road, Nagpur 440001',
      latitude: 21.1538,
      longitude: 79.0836,
      phone: '0712-6789100',
      emergencyServicesClaimed: true,
      verificationStatus: 'VERIFIED',
      sourceDataset: 'hospital-website',
      sourceVerified: true,
      isDuplicate: false,
      specialtiesList: ['Cardiology', 'Critical Care', 'Orthopedics'],
      createdAt: now,
      updatedAt: now,
    } as any,
  });

  // Also ensure at least one facility has null coordinates to verify GPS-off / non-geocoded search behavior
  await prisma.directoryFacility.create({
    data: {
      id: 'fac-test-max-remote-clinic',
      name: 'Max Ortho & Rehab Care Center',
      facilityType: 'CLINIC',
      categoryLabel: 'Orthopedic Clinic',
      ownership: 'PRIVATE',
      district: 'Nagpur',
      state: 'Maharashtra',
      tehsil: 'Katol',
      city: 'Katol',
      locality: 'Katol',
      address: 'Main Road, Katol, Nagpur District',
      latitude: null,
      longitude: null,
      emergencyServicesClaimed: false,
      verificationStatus: 'IMPORTED_SOURCE_FOUND',
      sourceDataset: 'nhp-directory',
      sourceVerified: false,
      isDuplicate: false,
      specialtiesList: ['Orthopedics'],
      createdAt: now,
      updatedAt: now,
    } as any,
  });

  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, () => {
      const addr = server.address() as any;
      baseUrl = `http://localhost:${addr.port}`;
      resolve();
    });
  });

  patientUser = await prisma.user.create({
    data: {
      email: `patient.search.${Date.now()}@lifelink.org.in`,
      passwordHash: 'hash',
      name: 'Search Verification Patient',
      role: Role.PATIENT,
    },
  });
  patientToken = generateTokens({
    id: patientUser.id,
    email: patientUser.email,
    name: patientUser.name,
    role: patientUser.role,
  }).accessToken;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('0. Normalizes whitespace consistently and case-insensitively matches', () => {
  assert.equal(normalizeHospitalSearchQuery('  MAX   Super  \t Hospital  '), 'MAX Super Hospital');
  assert.equal(normalizeHospitalSearchQuery('   '), '');
});

test('1. Search for "max" returns Max Super Speciality Hospital, Maxcare Hospital, and non-geocoded clinics across Book Doctor, Find Hospitals, Global Search & NANI', async () => {
  // Book Doctor endpoint
  const nearby = await jsonGet('/api/hospitals/nearby?search=max', {
    Authorization: `Bearer ${patientToken}`,
  });
  assert.equal(nearby.status, 200);
  assert.equal(nearby.body.success, true);
  assert.ok(nearby.body.total >= 3, `Expected >= 3 matches for "max", got ${nearby.body.total}`);
  const nearbyNames = nearby.body.hospitals.map((h: any) => h.name);
  assert.ok(
    nearbyNames.some((n: string) => n.toLowerCase().includes('max super speciality')),
    'Should include Max Super Speciality Hospital'
  );
  assert.ok(
    nearbyNames.some((n: string) => n.toLowerCase().includes('maxcare')),
    'Should include IMPORTED_SOURCE_FOUND Maxcare Hospital'
  );
  assert.ok(
    nearbyNames.some((n: string) => n.toLowerCase().includes('max ortho')),
    'Should include non-geocoded Katol Max Ortho Center on explicit search'
  );

  // Find Hospitals unified endpoint
  const unified = await jsonGet('/api/v1/directory/unified?type=ALL&district=Nagpur&search=max');
  assert.equal(unified.status, 200);
  assert.equal(unified.body.success, true);
  const unifiedNames = unified.body.data.map((r: any) => r.name);
  assert.ok(unifiedNames.some((n: string) => n.toLowerCase().includes('max super speciality')));
  assert.ok(unifiedNames.some((n: string) => n.toLowerCase().includes('maxcare')));

  // Global Header search endpoint
  const globalRes = await jsonGet('/api/v1/directory/search?q=max');
  assert.equal(globalRes.status, 200);
  assert.equal(globalRes.body.success, true);
  assert.ok(globalRes.body.hospitals.some((h: any) => h.name.toLowerCase().includes('max super speciality')));
  assert.ok(globalRes.body.hospitals.some((h: any) => h.name.toLowerCase().includes('maxcare')));

  // NANI search_hospitals tool
  const naniRes = await executeNaniTool(
    'search_hospitals',
    { search: 'max' },
    { id: patientUser.id, role: Role.PATIENT, name: patientUser.name }
  );
  assert.equal(naniRes.success, true);
  assert.ok(naniRes.data.facilities.some((h: any) => h.name.toLowerCase().includes('max super speciality')));
});

test('2 & 3. Search full name, aliases, uppercase/lowercase, and extra spaces (Max Super Speciality, Alexis, AIIMS, GMC, Kingsway)', async () => {
  const full = await jsonGet('/api/hospitals/nearby?search=Max%20Super%20Speciality%20Hospital');
  assert.equal(full.status, 200);
  assert.ok(full.body.total >= 1);
  assert.ok(full.body.hospitals[0].name.toLowerCase().includes('max super speciality'));

  const alias = await jsonGet('/api/hospitals/nearby?search=Alexis');
  assert.equal(alias.status, 200);
  assert.ok(alias.body.hospitals.some((h: any) => h.name.toLowerCase().includes('max super speciality')));

  const aiims = await jsonGet('/api/hospitals/nearby?search=%20%20aIiMs%20%20');
  assert.equal(aiims.status, 200);
  assert.ok(aiims.body.hospitals.some((h: any) => h.name.includes('AIIMS Nagpur')));

  const gmc = await jsonGet('/api/hospitals/nearby?search=GMC');
  assert.equal(gmc.status, 200);
  assert.ok(gmc.body.hospitals.some((h: any) => h.name.includes('Government Medical College')));

  const kingsway = await jsonGet('/api/hospitals/nearby?search=  KINGSWAY  ');
  assert.equal(kingsway.status, 200);
  assert.ok(kingsway.body.hospitals.some((h: any) => h.name.includes('Kingsway Hospitals')));
});

test('4 & 5. Partial / generic terms "hospital" and specialty "cardiology" return real matching centers', async () => {
  const genericRes = await jsonGet('/api/hospitals/nearby?search=hospital&limit=50');
  assert.equal(genericRes.status, 200);
  assert.ok(genericRes.body.total >= 4);

  const cardioRes = await jsonGet('/api/hospitals/nearby?search=cardiology&limit=50');
  assert.equal(cardioRes.status, 200);
  assert.ok(cardioRes.body.total >= 3);
  assert.ok(cardioRes.body.hospitals.some((h: any) => h.name.includes('Kingsway')));
  assert.ok(cardioRes.body.hospitals.some((h: any) => h.name.includes('AIIMS Nagpur')));
});

test('6 & 7. GPS disabled, far GPS search bypass, and clearing search restores full list', async () => {
  // Even when user GPS is >80km away (e.g., rural district) with small radius=15, explicit search STILL returns Max
  const farSearch = await jsonGet('/api/hospitals/nearby?lat=20.4&lng=79.1&radius=15&search=max');
  assert.equal(farSearch.status, 200);
  assert.ok(farSearch.body.total >= 2, 'Explicit search should not be hidden by 15km radius');

  // Same for unified directory endpoint (radius=10 from far coords still returns max)
  const farUnified = await jsonGet('/api/v1/directory/unified?type=ALL&district=Nagpur&lat=20.4&lng=79.1&radius=10&search=max');
  assert.equal(farUnified.status, 200);
  assert.ok(farUnified.body.data.some((d: any) => d.name.toLowerCase().includes('maxcare')));

  // When GPS is disabled and search is cleared (empty), full active list returns
  const clearedNoGps = await jsonGet('/api/hospitals/nearby');
  assert.equal(clearedNoGps.status, 200);
  assert.equal(clearedNoGps.body.hasLocation, false);
  assert.ok(clearedNoGps.body.total > nearbyCountForMax(clearedNoGps.body.hospitals), 'Full directory should exceed single query count');

  function nearbyCountForMax(list: any[]) {
    return list.filter((h) => h.name.toLowerCase().includes('max')).length;
  }
});

test('8. Persisted Nagpur dataset (.data/dev-store.json if present) retains full directory & Max records', () => {
  const storePath = path.resolve(__dirname, '../.data/dev-store.json');
  if (fs.existsSync(storePath)) {
    const raw = JSON.parse(fs.readFileSync(storePath, 'utf-8'));
    const rawEntries: any[] = Array.isArray(raw.directoryFacilities)
      ? raw.directoryFacilities.map((entry: any) => (Array.isArray(entry) ? entry[1] : entry))
      : Object.values<any>(raw.directoryFacilities || {});
    assert.ok(rawEntries.length >= 500, `Expected populated Nagpur store, found ${rawEntries.length}`);
    const maxMatches = rawEntries.filter((f) => String(f?.name || '').toLowerCase().includes('max'));
    assert.ok(maxMatches.length >= 2, `Persisted store must retain Max records, found ${maxMatches.length}`);
  }
});

test('9, 10 & 11. Empty DB returns empty safely; unmatched term returns 0 cleanly; RLS SELECT + FTS indexes exist in SQL schema', async () => {
  // Unmatched term
  const noMatch = await jsonGet('/api/hospitals/nearby?search=zzzzunmatchedmedicalterm999');
  assert.equal(noMatch.status, 200);
  assert.equal(noMatch.body.success, true);
  assert.equal(noMatch.body.total, 0);
  assert.deepEqual(noMatch.body.hospitals, []);

  // SQL RLS & FTS verification
  const sqlPath = path.resolve(__dirname, '../prisma/supabase_nagpur_directory_rls.sql');
  const sqlContent = fs.readFileSync(sqlPath, 'utf-8');
  assert.match(sqlContent, /ALTER TABLE "DirectoryFacility" ENABLE ROW LEVEL SECURITY/i);
  assert.match(sqlContent, /ALTER TABLE "Hospital" ENABLE ROW LEVEL SECURITY/i);
  assert.match(sqlContent, /ALTER TABLE "Doctor" ENABLE ROW LEVEL SECURITY/i);
  assert.match(sqlContent, /FOR SELECT\s+USING/i);
  assert.match(sqlContent, /gin_trgm_ops|to_tsvector\('simple'/i);

  // Empty DB handling (must restore seed data right after inside test)
  try {
    (prisma as any).clear();
    const emptyRes = await jsonGet('/api/hospitals/nearby?search=max');
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyRes.body.success, true);
    assert.equal(emptyRes.body.total, 0);
    assert.deepEqual(emptyRes.body.hospitals, []);
  } finally {
    (prisma as any).seedDefaultDevData();
  }
});
