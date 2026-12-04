-- LifeLink PostgreSQL & Supabase Row Level Security (RLS) Setup
-- Apply via psql / Supabase SQL Editor after running Prisma migrations.
-- Note: Direct PostgREST/Supabase client access is strictly locked down to the owner's row
-- via auth.uid() matched against "supabaseId" (or id), while the Express backend authenticates
-- through Prisma's privileged database role and enforces application-level RBAC + tenant scoping.

-- 1. Helper to resolve the current authenticated user's internal LifeLink User.id
CREATE OR REPLACE FUNCTION public.lifelink_current_user_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM "User"
  WHERE "supabaseId" = auth.uid()::text
     OR id = auth.uid()::text
  LIMIT 1;
$$;

-- 2. Enable RLS across identity, profile, clinical, and facility tables
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PatientProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DriverProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Hospital" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HospitalRegistration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmergencyContact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmergencyHealthAccessLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RefreshToken" ENABLE ROW LEVEL SECURITY;

-- 3. User policies: owner can read/update own safe profile row; no anonymous listing
DROP POLICY IF EXISTS user_self_select ON "User";
CREATE POLICY user_self_select ON "User"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL
    AND ("supabaseId" = auth.uid()::text OR id = public.lifelink_current_user_id())
  );

DROP POLICY IF EXISTS user_self_update ON "User";
CREATE POLICY user_self_update ON "User"
  FOR UPDATE
  USING (
    auth.uid() IS NOT NULL
    AND ("supabaseId" = auth.uid()::text OR id = public.lifelink_current_user_id())
  )
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND ("supabaseId" = auth.uid()::text OR id = public.lifelink_current_user_id())
  );

-- 4. PatientProfile policies: owner full control of own profile
DROP POLICY IF EXISTS patient_profile_owner_select ON "PatientProfile";
CREATE POLICY patient_profile_owner_select ON "PatientProfile"
  FOR SELECT
  USING (auth.uid() IS NOT NULL AND "userId" = public.lifelink_current_user_id());

DROP POLICY IF EXISTS patient_profile_owner_insert ON "PatientProfile";
CREATE POLICY patient_profile_owner_insert ON "PatientProfile"
  FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND "userId" = public.lifelink_current_user_id());

DROP POLICY IF EXISTS patient_profile_owner_update ON "PatientProfile";
CREATE POLICY patient_profile_owner_update ON "PatientProfile"
  FOR UPDATE
  USING (auth.uid() IS NOT NULL AND "userId" = public.lifelink_current_user_id())
  WITH CHECK (auth.uid() IS NOT NULL AND "userId" = public.lifelink_current_user_id());

-- 5. DriverProfile policies: driver can read/update own profile; hospital admins see their hospital's drivers
DROP POLICY IF EXISTS driver_profile_owner_or_hospital_select ON "DriverProfile";
CREATE POLICY driver_profile_owner_or_hospital_select ON "DriverProfile"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "userId" = public.lifelink_current_user_id()
      OR "hospitalId" IN (
        SELECT h.id FROM "Hospital" h WHERE h."adminUserId" = public.lifelink_current_user_id()
      )
    )
  );

-- 6. EmergencyContact policies: patient owns their contacts
DROP POLICY IF EXISTS emergency_contact_owner_all ON "EmergencyContact";
CREATE POLICY emergency_contact_owner_all ON "EmergencyContact"
  FOR ALL
  USING (auth.uid() IS NOT NULL AND "patientId" = public.lifelink_current_user_id())
  WITH CHECK (auth.uid() IS NOT NULL AND "patientId" = public.lifelink_current_user_id());

-- 7. EmergencyHealthAccessLog policies: patient can audit reads of their medical profile
DROP POLICY IF EXISTS emergency_access_log_patient_select ON "EmergencyHealthAccessLog";
CREATE POLICY emergency_access_log_patient_select ON "EmergencyHealthAccessLog"
  FOR SELECT
  USING (auth.uid() IS NOT NULL AND "patientId" = public.lifelink_current_user_id());

-- 8. Hospital policies: verified hospitals publicly readable; admin updates own hospital
DROP POLICY IF EXISTS hospital_public_verified_select ON "Hospital";
CREATE POLICY hospital_public_verified_select ON "Hospital"
  FOR SELECT
  USING (
    "verificationState" = 'VERIFIED'
    OR (auth.uid() IS NOT NULL AND "adminUserId" = public.lifelink_current_user_id())
  );

DROP POLICY IF EXISTS hospital_admin_update ON "Hospital";
CREATE POLICY hospital_admin_update ON "Hospital"
  FOR UPDATE
  USING (auth.uid() IS NOT NULL AND "adminUserId" = public.lifelink_current_user_id())
  WITH CHECK (auth.uid() IS NOT NULL AND "adminUserId" = public.lifelink_current_user_id());

-- 9. HospitalRegistration & RefreshToken: backend service-role only (no direct PostgREST access)
DROP POLICY IF EXISTS hospital_reg_no_direct_access ON "HospitalRegistration";
CREATE POLICY hospital_reg_no_direct_access ON "HospitalRegistration"
  FOR ALL
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS refresh_token_no_direct_access ON "RefreshToken";
CREATE POLICY refresh_token_no_direct_access ON "RefreshToken"
  FOR ALL
  USING (false)
  WITH CHECK (false);

