import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';
import { inMemoryDb } from '../db';

async function syncToPostgresOrSupabase() {
  console.log('=== LifeLink Nagpur District Database & Supabase Sync Check ===');

  const facilities = Array.from(inMemoryDb.directoryFacilities.values());
  const ambulances = Array.from(inMemoryDb.directoryAmbulanceServices.values());
  const doctors = Array.from(inMemoryDb.doctors.values());
  const dataSources = Array.from(inMemoryDb.dataSources.values());
  const importLogs = Array.from(inMemoryDb.directoryImportLogs.values());

  console.log(
    `Loaded snapshot from .data/dev-store.json: ${facilities.length} facilities, ${ambulances.length} ambulance providers, ${doctors.length} doctors, ${dataSources.length} data sources, ${importLogs.length} import logs.`
  );

  // 1. Check PostgreSQL Prisma connection
  const dbUrl = process.env.DATABASE_URL;
  let pgConnected = false;
  if (dbUrl) {
    const pgClient = new PrismaClient();
    try {
      await pgClient.$connect();
      await pgClient.$queryRaw`SELECT 1`;
      pgConnected = true;
      console.log('[PostgreSQL] Connected successfully. Starting idempotent upsert...');

      for (const s of dataSources) {
        await pgClient.dataSource.upsert({
          where: { sourceKey: s.sourceKey },
          create: {
            id: s.id,
            sourceKey: s.sourceKey,
            sourceName: s.sourceName,
            sourceType: s.sourceType,
            sourceUrl: s.sourceUrl,
            license: s.license || 'Public Attribution',
            permittedUsage: s.permittedUsage || null,
            updateFrequency: s.updateFrequency || 'DAILY',
            ingestionStatus: s.ingestionStatus || 'ACTIVE',
            retrievalDate: s.retrievalDate ? new Date(s.retrievalDate) : new Date(),
            recordsDiscovered: s.recordsDiscovered || 0,
            recordsImported: s.recordsImported || 0,
            lastError: s.lastError || null,
          },
          update: {
            retrievalDate: new Date(),
            ingestionStatus: s.ingestionStatus || 'ACTIVE',
            recordsDiscovered: s.recordsDiscovered || 0,
            recordsImported: s.recordsImported || 0,
            lastError: s.lastError || null,
          },
        });
      }

      for (const f of facilities) {
        await pgClient.directoryFacility.upsert({
          where: { id: f.id },
          create: {
            id: f.id,
            name: f.name,
            alternateNames: f.alternateNames || [],
            facilityType: f.facilityType,
            ownership: f.ownership,
            address: f.address,
            locality: f.locality || '',
            village: f.village || null,
            tehsil: f.tehsil || 'Nagpur Urban',
            district: f.district || 'Nagpur',
            state: f.state || 'Maharashtra',
            city: f.city || 'Nagpur',
            pincode: f.pincode || null,
            lat: f.lat ?? null,
            lng: f.lng ?? null,
            isGeocoded: Boolean(f.isGeocoded),
            contactNumber: f.contactNumber || 'Not listed',
            alternateNumber: f.alternateNumber || null,
            emergencyPhone: f.emergencyPhone || null,
            ambulancePhone: f.ambulancePhone || null,
            publicEmail: f.publicEmail || null,
            website: f.website || null,
            registrationNumber: f.registrationNumber || null,
            specialties: f.specialties || [],
            emergencyServicesClaimed: Boolean(f.emergencyServicesClaimed),
            dataSourceId: f.dataSourceId || null,
            sourceRecordId: f.sourceRecordId || null,
            sourceUrl: f.sourceUrl || 'https://nagpur.gov.in',
            dataProvenance: f.dataProvenance || 'Public Directory',
            sourceType: f.sourceType || 'OSM_OVERPASS_API',
            sourceRetrievedAt: f.sourceRetrievedAt ? new Date(f.sourceRetrievedAt) : new Date(),
            license: f.license || null,
            permittedUsage: f.permittedUsage || null,
            verificationStatus: f.verificationStatus || 'IMPORTED_SOURCE_FOUND',
            contactVerificationStatus: f.contactVerificationStatus || 'UNVERIFIED',
            dataConfidence: f.dataConfidence || 'EXTERNAL_VERIFIED',
            coverageGroup: f.coverageGroup || 'NAGPUR_DISTRICT',
            isDuplicate: Boolean(f.isDuplicate),
            duplicateOfId: f.duplicateOfId || null,
            notes: f.notes || null,
          },
          update: {
            tehsil: f.tehsil || 'Nagpur Urban',
            address: f.address,
            lat: f.lat ?? null,
            lng: f.lng ?? null,
            isGeocoded: Boolean(f.isGeocoded),
            contactNumber: f.contactNumber || 'Not listed',
            updatedAt: new Date(),
          },
        });
      }

      console.log(`[PostgreSQL] Upserted ${facilities.length} DirectoryFacility rows cleanly.`);
    } catch (err: any) {
      console.warn(`[PostgreSQL] Connection/sync skipped: ${err?.message?.split('\n')[0] || err}`);
    } finally {
      await pgClient.$disconnect().catch(() => {});
    }
  } else {
    console.warn('[PostgreSQL] DATABASE_URL not set.');
  }

  // 2. Check Supabase REST API connection (requires real service role key for table writes under RLS)
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !serviceKey) {
    console.warn(
      `[Supabase REST] Sync skipped: url=${supabaseUrl || 'UNSET'}, SUPABASE_SERVICE_ROLE_KEY=${serviceKey ? 'SET' : 'MISSING'}`
    );
  } else {
    try {
      const sb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
      const { error } = await sb.from('DirectoryFacility').upsert(
        facilities.slice(0, 500).map((f: any) => ({
          id: f.id,
          name: f.name,
          facilityType: f.facilityType,
          ownership: f.ownership,
          address: f.address,
          locality: f.locality,
          village: f.village || null,
          tehsil: f.tehsil,
          district: f.district || 'Nagpur',
          state: f.state || 'Maharashtra',
          city: f.city || 'Nagpur',
          pincode: f.pincode || null,
          lat: f.lat ?? null,
          lng: f.lng ?? null,
          isGeocoded: Boolean(f.isGeocoded),
          contactNumber: f.contactNumber || 'Not listed',
          sourceUrl: f.sourceUrl,
          sourceName: f.sourceName,
          sourceType: f.sourceType,
          verificationStatus: f.verificationStatus,
        })),
        { onConflict: 'id' }
      );
      if (error) {
        console.warn(`[Supabase REST] Upsert failed: ${error.message}`);
      } else {
        console.log('[Supabase REST] Upsert succeeded.');
      }
    } catch (err: any) {
      console.warn(`[Supabase REST] Reachability error: ${err?.message || err}`);
    }
  }

  console.log('\nSQL Migration File: life link/backend/prisma/supabase_nagpur_directory_rls.sql');
  console.log(`Status Summary: pgConnected=${pgConnected}, activeStoreCount=${facilities.length} facilities / ${ambulances.length} ambulance providers / ${doctors.length} doctors.`);
}

syncToPostgresOrSupabase().catch((err) => {
  console.error(err);
  process.exit(1);
});
