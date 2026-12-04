-- =============================================================================
-- LifeLink Nagpur District Healthcare Directory — PostgreSQL / Supabase Migration & RLS
-- Apply via Supabase SQL Editor or psql against your Supabase PostgreSQL instance.
-- =============================================================================

-- 1. Data Sources registry
CREATE TABLE IF NOT EXISTS "DataSource" (
  "id" TEXT PRIMARY KEY,
  "sourceKey" TEXT NOT NULL UNIQUE,
  "sourceName" TEXT NOT NULL,
  "sourceUrl" TEXT NOT NULL,
  "sourceType" TEXT NOT NULL,
  "license" TEXT NOT NULL,
  "permittedUsage" TEXT,
  "retrievalDate" TIMESTAMP WITH TIME ZONE,
  "sourceUpdateDate" TIMESTAMP WITH TIME ZONE,
  "updateFrequency" TEXT,
  "ingestionStatus" TEXT NOT NULL DEFAULT 'IDLE',
  "recordsDiscovered" INTEGER NOT NULL DEFAULT 0,
  "recordsImported" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "DataSource_sourceType_idx" ON "DataSource" ("sourceType");
CREATE INDEX IF NOT EXISTS "DataSource_ingestionStatus_idx" ON "DataSource" ("ingestionStatus");

-- 2. Directory Import Audit Logs
CREATE TABLE IF NOT EXISTS "DirectoryImportLog" (
  "id" TEXT PRIMARY KEY,
  "sourceId" TEXT NOT NULL REFERENCES "DataSource"("id") ON DELETE CASCADE,
  "sourceName" TEXT,
  "entityType" TEXT NOT NULL DEFAULT 'FACILITY',
  "importedCount" INTEGER NOT NULL DEFAULT 0,
  "updatedCount" INTEGER NOT NULL DEFAULT 0,
  "duplicateCount" INTEGER NOT NULL DEFAULT 0,
  "rejectedCount" INTEGER NOT NULL DEFAULT 0,
  "errorDetails" JSONB,
  "status" TEXT NOT NULL DEFAULT 'COMPLETED',
  "triggeredBy" TEXT,
  "importStartedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  "importCompletedAt" TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS "DirectoryImportLog_sourceId_idx" ON "DirectoryImportLog" ("sourceId");
CREATE INDEX IF NOT EXISTS "DirectoryImportLog_status_idx" ON "DirectoryImportLog" ("status");

-- 3. Live Ambulance GPS Telemetry Log (distinct from provider directory & static fleet)
CREATE TABLE IF NOT EXISTS "LiveAmbulanceLocation" (
  "id" TEXT PRIMARY KEY,
  "vehicleId" TEXT NOT NULL REFERENCES "Ambulance"("id") ON DELETE CASCADE,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "gpsAccuracy" DOUBLE PRECISION,
  "recordedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "LiveAmbulanceLocation_vehicleId_recordedAt_idx"
  ON "LiveAmbulanceLocation" ("vehicleId", "recordedAt" DESC);

-- 4. Extend existing directory tables cleanly (non-destructive)
ALTER TABLE "DirectoryFacility"
  ADD COLUMN IF NOT EXISTS "registrationNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "village" TEXT,
  ADD COLUMN IF NOT EXISTS "dataSourceId" TEXT,
  ADD COLUMN IF NOT EXISTS "sourceRecordId" TEXT,
  ADD COLUMN IF NOT EXISTS "license" TEXT,
  ADD COLUMN IF NOT EXISTS "permittedUsage" TEXT;

CREATE INDEX IF NOT EXISTS "DirectoryFacility_district_tehsil_idx" ON "DirectoryFacility" ("district", "tehsil");
CREATE INDEX IF NOT EXISTS "DirectoryFacility_dataSourceId_idx" ON "DirectoryFacility" ("dataSourceId");
CREATE INDEX IF NOT EXISTS "DirectoryFacility_sourceRecordId_idx" ON "DirectoryFacility" ("sourceRecordId");

ALTER TABLE "DirectoryAmbulanceService"
  ADD COLUMN IF NOT EXISTS "village" TEXT,
  ADD COLUMN IF NOT EXISTS "dataSourceId" TEXT,
  ADD COLUMN IF NOT EXISTS "sourceRecordId" TEXT,
  ADD COLUMN IF NOT EXISTS "license" TEXT;

CREATE INDEX IF NOT EXISTS "DirectoryAmbulanceService_district_tehsil_idx"
  ON "DirectoryAmbulanceService" ("district", "tehsil");

ALTER TABLE "Doctor"
  ADD COLUMN IF NOT EXISTS "professionalAddress" TEXT,
  ADD COLUMN IF NOT EXISTS "publiclyListedContact" TEXT,
  ADD COLUMN IF NOT EXISTS "dataSourceId" TEXT,
  ADD COLUMN IF NOT EXISTS "lastVerifiedAt" TIMESTAMP WITH TIME ZONE;

-- 5. Enable Row Level Security (RLS) across Directory, Ingestion, and Telemetry tables
ALTER TABLE "DirectoryFacility" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DirectoryAmbulanceService" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DirectoryReviewIssue" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Doctor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HospitalDoctor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DataSource" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DirectoryImportLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LiveAmbulanceLocation" ENABLE ROW LEVEL SECURITY;

-- Public read access ONLY for non-duplicate public healthcare facilities & ambulance directories
DROP POLICY IF EXISTS public_directory_facility_read ON "DirectoryFacility";
CREATE POLICY public_directory_facility_read ON "DirectoryFacility"
  FOR SELECT
  USING ("isDuplicate" = FALSE AND "recordStatus" <> 'DUPLICATE');

DROP POLICY IF EXISTS public_directory_ambulance_read ON "DirectoryAmbulanceService";
CREATE POLICY public_directory_ambulance_read ON "DirectoryAmbulanceService"
  FOR SELECT
  USING ("isDuplicate" = FALSE AND "recordStatus" <> 'DUPLICATE');

DROP POLICY IF EXISTS public_doctor_directory_read ON "Doctor";
CREATE POLICY public_doctor_directory_read ON "Doctor"
  FOR SELECT
  USING ("isActive" = TRUE);

DROP POLICY IF EXISTS public_hospital_doctor_read ON "HospitalDoctor";
CREATE POLICY public_hospital_doctor_read ON "HospitalDoctor"
  FOR SELECT
  USING (TRUE);

-- Administrative ingestion tables restricted strictly to service_role or SUPER_ADMIN
DROP POLICY IF EXISTS admin_data_source_manage ON "DataSource";
CREATE POLICY admin_data_source_manage ON "DataSource"
  FOR ALL
  USING (
    auth.role() = 'service_role'
    OR EXISTS (
      SELECT 1 FROM "User" u
      WHERE (u."supabaseId" = auth.uid()::text OR u.id = auth.uid()::text)
        AND u.role = 'SUPER_ADMIN'
    )
  )
  WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS admin_import_log_manage ON "DirectoryImportLog";
CREATE POLICY admin_import_log_manage ON "DirectoryImportLog"
  FOR ALL
  USING (
    auth.role() = 'service_role'
    OR EXISTS (
      SELECT 1 FROM "User" u
      WHERE (u."supabaseId" = auth.uid()::text OR u.id = auth.uid()::text)
        AND u.role = 'SUPER_ADMIN'
    )
  )
  WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS admin_review_issue_manage ON "DirectoryReviewIssue";
CREATE POLICY admin_review_issue_manage ON "DirectoryReviewIssue"
  FOR ALL
  USING (
    auth.role() = 'service_role'
    OR EXISTS (
      SELECT 1 FROM "User" u
      WHERE (u."supabaseId" = auth.uid()::text OR u.id = auth.uid()::text)
        AND u.role = 'SUPER_ADMIN'
    )
  )
  WITH CHECK (auth.role() = 'service_role');

-- Live GPS location telemetry is strictly scoped via live_ambulance_location_scoped_select (supabase_phase1_emergency_rls.sql);
-- never grant blanket authenticated read access here.
DROP POLICY IF EXISTS live_ambulance_location_read ON "LiveAmbulanceLocation";

DROP POLICY IF EXISTS live_ambulance_location_write ON "LiveAmbulanceLocation";
CREATE POLICY live_ambulance_location_write ON "LiveAmbulanceLocation"
  FOR INSERT
  WITH CHECK (auth.role() = 'service_role');

-- 6. Public read policy restricted to VERIFIED hospitals (or owning hospital admin / SUPER_ADMIN)
ALTER TABLE "Hospital" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS public_hospital_read ON "Hospital";
CREATE POLICY public_hospital_read ON "Hospital"
  FOR SELECT
  USING (
    "verificationState" = 'VERIFIED'
    OR "adminUserId" = public.lifelink_current_user_id()
    OR EXISTS (
      SELECT 1 FROM "User" u
      WHERE (u."supabaseId" = auth.uid()::text OR u.id = auth.uid()::text)
        AND u.role = 'SUPER_ADMIN'
    )
  );

-- 7. PostgreSQL Full-Text Search (FTS) & Trigram ILIKE Acceleration Indexes
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "DirectoryFacility_fts_idx" ON "DirectoryFacility"
  USING GIN (to_tsvector('simple',
    coalesce("name", '') || ' ' ||
    coalesce("address", '') || ' ' ||
    coalesce("locality", '') || ' ' ||
    coalesce("tehsil", '') || ' ' ||
    coalesce("village", '') || ' ' ||
    coalesce("city", '') || ' ' ||
    coalesce("facilityType", '')
  ));

CREATE INDEX IF NOT EXISTS "DirectoryFacility_name_trgm_idx" ON "DirectoryFacility"
  USING GIN ("name" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Hospital_name_trgm_idx" ON "Hospital"
  USING GIN ("name" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Doctor_fts_idx" ON "Doctor"
  USING GIN (to_tsvector('simple',
    coalesce("name", '') || ' ' ||
    coalesce("specialization", '') || ' ' ||
    coalesce("designation", '')
  ));

