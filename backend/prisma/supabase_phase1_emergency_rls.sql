-- LifeLink Phase 1 Emergency Response Schema Extensions, Constraints, Atomic Accept RPC & RLS Policies
-- Apply in Supabase SQL Editor or via psql after running Prisma migrations.
-- Ensures strict multi-tenant least-privilege isolation even if Supabase PostgREST/Realtime is queried directly.

BEGIN;

-- =============================================================================
-- 1. SCHEMA EXTENSIONS (IDEMPOTENT)
-- =============================================================================

ALTER TABLE "EmergencyRequest"
  ADD COLUMN IF NOT EXISTS "pickupAccuracyMeters" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT,
  ADD COLUMN IF NOT EXISTS "hospitalAcknowledgedAt" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "hospitalAcknowledgedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "hospitalHandoverStatus" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "EmergencyRequest_idempotencyKey_key"
  ON "EmergencyRequest"("idempotencyKey")
  WHERE "idempotencyKey" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "EmergencyRequest_createdAt_idx"
  ON "EmergencyRequest"("createdAt");

ALTER TABLE "LiveAmbulanceLocation"
  ADD COLUMN IF NOT EXISTS "tripId" TEXT,
  ADD COLUMN IF NOT EXISTS "speedKmH" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "movementStatus" TEXT;

CREATE INDEX IF NOT EXISTS "LiveAmbulanceLocation_tripId_recordedAt_idx"
  ON "LiveAmbulanceLocation"("tripId", "recordedAt");

CREATE TABLE IF NOT EXISTS "HospitalNotification" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "hospitalId" TEXT NOT NULL REFERENCES "Hospital"("id") ON DELETE CASCADE,
  "requestId" TEXT NOT NULL REFERENCES "EmergencyRequest"("id") ON DELETE CASCADE,
  "eventType" TEXT NOT NULL DEFAULT 'EMERGENCY_ROUTED',
  "severity" TEXT NOT NULL DEFAULT 'HIGH',
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'UNACKNOWLEDGED',
  "acknowledgedById" TEXT,
  "acknowledgedAt" TIMESTAMPTZ,
  "handoverStatus" TEXT,
  "metadata" TEXT,
  "isDemo" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "HospitalNotification_hospitalId_status_idx"
  ON "HospitalNotification"("hospitalId", "status");

CREATE INDEX IF NOT EXISTS "HospitalNotification_requestId_idx"
  ON "HospitalNotification"("requestId");

CREATE INDEX IF NOT EXISTS "HospitalNotification_createdAt_idx"
  ON "HospitalNotification"("createdAt");

-- =============================================================================
-- 2. DATA INTEGRITY CONSTRAINTS
-- =============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'EmergencyRequest_pickup_coords_valid'
  ) THEN
    ALTER TABLE "EmergencyRequest"
      ADD CONSTRAINT "EmergencyRequest_pickup_coords_valid"
      CHECK ("pickupLat" BETWEEN -90 AND 90 AND "pickupLng" BETWEEN -180 AND 180);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'EmergencyRequest_accuracy_non_negative'
  ) THEN
    ALTER TABLE "EmergencyRequest"
      ADD CONSTRAINT "EmergencyRequest_accuracy_non_negative"
      CHECK ("pickupAccuracyMeters" IS NULL OR "pickupAccuracyMeters" >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'LiveAmbulanceLocation_coords_valid'
  ) THEN
    ALTER TABLE "LiveAmbulanceLocation"
      ADD CONSTRAINT "LiveAmbulanceLocation_coords_valid"
      CHECK ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180);
  END IF;
END $$;

-- =============================================================================
-- 3. ATOMIC OFFER ACCEPTANCE TRANSACTION FUNCTION (ANTI DOUBLE-ACCEPT LOCK)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.accept_dispatch_offer_atomic(
  p_attempt_id TEXT,
  p_driver_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt RECORD;
  v_request RECORD;
  v_ambulance RECORD;
  v_trip_id TEXT;
BEGIN
  SELECT * INTO v_attempt
  FROM "DispatchAttempt"
  WHERE "id" = p_attempt_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dispatch attempt not found';
  END IF;

  IF v_attempt."driverId" IS DISTINCT FROM p_driver_id THEN
    RAISE EXCEPTION 'Dispatch attempt belongs to another driver';
  END IF;

  IF v_attempt."status" <> 'OFFERED' THEN
    RAISE EXCEPTION 'Dispatch attempt is no longer OFFERED';
  END IF;

  IF v_attempt."expiresAt" < NOW() THEN
    UPDATE "DispatchAttempt"
    SET "status" = 'EXPIRED', "respondedAt" = NOW()
    WHERE "id" = v_attempt."id";
    RAISE EXCEPTION 'Dispatch offer expired';
  END IF;

  SELECT * INTO v_request
  FROM "EmergencyRequest"
  WHERE "id" = v_attempt."requestId"
  FOR UPDATE;

  IF NOT FOUND OR v_request."status" NOT IN ('SEARCHING', 'OFFERED') THEN
    RAISE EXCEPTION 'Emergency request is no longer awaiting dispatch';
  END IF;

  SELECT * INTO v_ambulance
  FROM "Ambulance"
  WHERE "id" = v_attempt."ambulanceId"
  FOR UPDATE;

  IF NOT FOUND OR NOT v_ambulance."isAvailable" THEN
    RAISE EXCEPTION 'Assigned ambulance is no longer available';
  END IF;

  UPDATE "DispatchAttempt"
  SET "status" = 'ACCEPTED', "respondedAt" = NOW()
  WHERE "id" = v_attempt."id";

  UPDATE "DispatchAttempt"
  SET "status" = 'CANCELLED', "respondedAt" = NOW(), "rejectionReason" = 'Accepted by competing driver'
  WHERE "requestId" = v_request."id"
    AND "id" <> v_attempt."id"
    AND "status" = 'OFFERED';

  UPDATE "Ambulance"
  SET "isAvailable" = FALSE, "lastUpdated" = NOW()
  WHERE "id" = v_ambulance."id";

  UPDATE "EmergencyRequest"
  SET "status" = 'ACCEPTED',
      "driverId" = p_driver_id,
      "ambulanceId" = v_ambulance."id",
      "hospitalId" = COALESCE(v_request."hospitalId", v_ambulance."hospitalId"),
      "operatorId" = COALESCE(v_request."operatorId", v_ambulance."operatorId"),
      "updatedAt" = NOW()
  WHERE "id" = v_request."id";

  v_trip_id := gen_random_uuid()::text;

  INSERT INTO "EmergencyTrip" (
    "id", "requestId", "driverId", "ambulanceId", "hospitalId", "operatorId",
    "pickupLat", "pickupLng", "pickupAddress",
    "status", "startedAt", "updatedAt"
  ) VALUES (
    v_trip_id, v_request."id", p_driver_id, v_ambulance."id",
    COALESCE(v_request."hospitalId", v_ambulance."hospitalId"),
    COALESCE(v_request."operatorId", v_ambulance."operatorId"),
    v_request."pickupLat", v_request."pickupLng", v_request."pickupAddress",
    'ACCEPTED', NOW(), NOW()
  );

  INSERT INTO "EmergencyEvent" (
    "id", "requestId", "tripId", "actorId", "actorRole",
    "eventType", "previousState", "newState", "timestamp"
  ) VALUES (
    gen_random_uuid()::text, v_request."id", v_trip_id, p_driver_id, 'DRIVER',
    'OFFER_ACCEPTED', v_request."status"::text, 'ACCEPTED', NOW()
  );

  RETURN jsonb_build_object(
    'requestId', v_request."id",
    'tripId', v_trip_id,
    'ambulanceId', v_ambulance."id",
    'driverId', p_driver_id,
    'hospitalId', COALESCE(v_request."hospitalId", v_ambulance."hospitalId")
  );
END;
$$;

-- =============================================================================
-- 4. LEAST-PRIVILEGE RLS HELPERS & POLICIES
-- =============================================================================

CREATE OR REPLACE FUNCTION public.lifelink_current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT "role"::text
  FROM "User"
  WHERE "id" = public.lifelink_current_user_id()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.lifelink_current_hospital_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT "id"
  FROM "Hospital"
  WHERE "adminUserId" = public.lifelink_current_user_id()
  LIMIT 1;
$$;

ALTER TABLE "EmergencyRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DispatchAttempt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmergencyTrip" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmergencyEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LiveAmbulanceLocation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HospitalNotification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Ambulance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HospitalBed" ENABLE ROW LEVEL SECURITY;

-- EmergencyRequest: Patient owns their SOS, assigned driver sees active assigned SOS, target hospital sees inbound SOS
DROP POLICY IF EXISTS emergency_request_patient_select ON "EmergencyRequest";
CREATE POLICY emergency_request_patient_select ON "EmergencyRequest"
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "driverId" = public.lifelink_current_user_id()
      OR ("hospitalId" IS NOT NULL AND "hospitalId" = public.lifelink_current_hospital_id())
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS emergency_request_patient_insert ON "EmergencyRequest";
CREATE POLICY emergency_request_patient_insert ON "EmergencyRequest"
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND "patientId" = public.lifelink_current_user_id()
  );

DROP POLICY IF EXISTS emergency_request_participant_update ON "EmergencyRequest";
CREATE POLICY emergency_request_participant_update ON "EmergencyRequest"
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "driverId" = public.lifelink_current_user_id()
      OR ("hospitalId" IS NOT NULL AND "hospitalId" = public.lifelink_current_hospital_id())
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- DispatchAttempt: Only targeted driver or owning patient/admin can read; only backend/target driver updates
DROP POLICY IF EXISTS dispatch_attempt_scoped_select ON "DispatchAttempt";
CREATE POLICY dispatch_attempt_scoped_select ON "DispatchAttempt"
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      "driverId" = public.lifelink_current_user_id()
      OR EXISTS (
        SELECT 1 FROM "EmergencyRequest" er
        WHERE er."id" = "DispatchAttempt"."requestId"
          AND er."patientId" = public.lifelink_current_user_id()
      )
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- EmergencyTrip: Patient of request, assigned driver, target hospital admin, or SUPER_ADMIN
DROP POLICY IF EXISTS emergency_trip_scoped_select ON "EmergencyTrip";
CREATE POLICY emergency_trip_scoped_select ON "EmergencyTrip"
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      "driverId" = public.lifelink_current_user_id()
      OR ("hospitalId" IS NOT NULL AND "hospitalId" = public.lifelink_current_hospital_id())
      OR EXISTS (
        SELECT 1 FROM "EmergencyRequest" er
        WHERE er."id" = "EmergencyTrip"."requestId"
          AND er."patientId" = public.lifelink_current_user_id()
      )
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- EmergencyEvent: Scoped to request participants
DROP POLICY IF EXISTS emergency_event_scoped_select ON "EmergencyEvent";
CREATE POLICY emergency_event_scoped_select ON "EmergencyEvent"
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      "actorId" = public.lifelink_current_user_id()
      OR EXISTS (
        SELECT 1 FROM "EmergencyRequest" er
        WHERE er."id" = "EmergencyEvent"."requestId"
          AND (
            er."patientId" = public.lifelink_current_user_id()
            OR er."driverId" = public.lifelink_current_user_id()
            OR (er."hospitalId" IS NOT NULL AND er."hospitalId" = public.lifelink_current_hospital_id())
          )
      )
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- LiveAmbulanceLocation: Patient tracking active trip, vehicle's assigned driver, destination hospital, or SUPER_ADMIN
DROP POLICY IF EXISTS live_ambulance_location_scoped_select ON "LiveAmbulanceLocation";
CREATE POLICY live_ambulance_location_scoped_select ON "LiveAmbulanceLocation"
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      EXISTS (
        SELECT 1 FROM "Ambulance" a
        WHERE a."id" = "LiveAmbulanceLocation"."vehicleId"
          AND a."driverId" = public.lifelink_current_user_id()
      )
      OR EXISTS (
        SELECT 1 FROM "EmergencyRequest" er
        WHERE er."ambulanceId" = "LiveAmbulanceLocation"."vehicleId"
          AND er."status" IN ('ACCEPTED', 'ARRIVING', 'AMBULANCE_ARRIVING', 'PATIENT_PICKED_UP', 'IN_TRANSIT', 'AT_DESTINATION', 'AT_HOSPITAL')
          AND (
            er."patientId" = public.lifelink_current_user_id()
            OR (er."hospitalId" IS NOT NULL AND er."hospitalId" = public.lifelink_current_hospital_id())
          )
      )
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS live_ambulance_location_driver_insert ON "LiveAmbulanceLocation";
CREATE POLICY live_ambulance_location_driver_insert ON "LiveAmbulanceLocation"
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND EXISTS (
      SELECT 1 FROM "Ambulance" a
      WHERE a."id" = "LiveAmbulanceLocation"."vehicleId"
        AND a."driverId" = public.lifelink_current_user_id()
    )
  );

-- HospitalNotification: Strictly scoped to destination hospital admin or SUPER_ADMIN
DROP POLICY IF EXISTS hospital_notification_scoped_select ON "HospitalNotification";
CREATE POLICY hospital_notification_scoped_select ON "HospitalNotification"
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS hospital_notification_scoped_update ON "HospitalNotification";
CREATE POLICY hospital_notification_scoped_update ON "HospitalNotification"
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND (
      "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- Ambulance & HospitalBed
DROP POLICY IF EXISTS ambulance_scoped_select ON "Ambulance";
CREATE POLICY ambulance_scoped_select ON "Ambulance"
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      "driverId" = public.lifelink_current_user_id()
      OR ("hospitalId" IS NOT NULL AND "hospitalId" = public.lifelink_current_hospital_id())
      OR EXISTS (
        SELECT 1 FROM "EmergencyRequest" er
        WHERE er."ambulanceId" = "Ambulance"."id"
          AND er."patientId" = public.lifelink_current_user_id()
          AND er."status" IN ('ACCEPTED', 'ARRIVING', 'AMBULANCE_ARRIVING', 'PATIENT_PICKED_UP', 'IN_TRANSIT', 'AT_DESTINATION', 'AT_HOSPITAL')
      )
      OR EXISTS (
        SELECT 1 FROM "AmbulanceOperator" op
        WHERE op."id" = "Ambulance"."operatorId"
          AND op."adminUserId" = public.lifelink_current_user_id()
      )
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- HospitalBed contains patientName/patientId for admitted/reserved beds; restrict reads to the owning hospital or SUPER_ADMIN.
DROP POLICY IF EXISTS hospital_bed_public_read ON "HospitalBed";
DROP POLICY IF EXISTS hospital_bed_scoped_select ON "HospitalBed";
CREATE POLICY hospital_bed_scoped_select ON "HospitalBed"
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS hospital_bed_admin_write ON "HospitalBed";
CREATE POLICY hospital_bed_admin_write ON "HospitalBed"
  FOR ALL USING (
    auth.uid() IS NOT NULL AND (
      "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

COMMIT;
