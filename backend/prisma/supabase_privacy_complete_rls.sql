-- =============================================================================
-- LifeLink 2.0 Complete Account-Level Privacy & Tenant Isolation RLS Policies
-- =============================================================================
-- Run AFTER supabase_auth_rls.sql, supabase_phase1_emergency_rls.sql, and
-- supabase_nagpur_directory_rls.sql inside the Supabase SQL Editor (or PostgreSQL).
--
-- Goals:
--   1. Reconcile conflicting policies from earlier scripts so no permissive
--      SELECT policy bypasses tenant/account isolation.
--   2. Enforce RLS across ALL clinical, patient, doctor, driver, hospital,
--      operator, notification, trip-share, onboarding, and admin audit tables.
--   3. Express backend uses a privileged database connection / service_role and
--      enforces route + Socket.IO authorization; these policies protect direct
--      Supabase PostgREST / Realtime client connections using auth.uid().
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Core Identity Resolution Helpers (Idempotent, pinned search_path)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.lifelink_current_user_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    NULLIF((SELECT u.id FROM "User" u WHERE u."supabaseId" = auth.uid()::text LIMIT 1), ''),
    auth.uid()::text
  );
$$;

CREATE OR REPLACE FUNCTION public.lifelink_current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.role::text
  FROM "User" u
  WHERE u."supabaseId" = auth.uid()::text OR u.id = auth.uid()::text
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.lifelink_current_hospital_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT h.id FROM "Hospital" h WHERE h."adminUserId" = public.lifelink_current_user_id() LIMIT 1),
    (SELECT u."hospitalId" FROM "User" u WHERE u.id = public.lifelink_current_user_id() LIMIT 1)
  );
$$;

CREATE OR REPLACE FUNCTION public.lifelink_current_operator_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT op.id FROM "AmbulanceOperator" op WHERE op."adminUserId" = public.lifelink_current_user_id() LIMIT 1),
    (SELECT u."operatorId" FROM "User" u WHERE u.id = public.lifelink_current_user_id() LIMIT 1)
  );
$$;

CREATE OR REPLACE FUNCTION public.lifelink_current_doctor_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT d.id
  FROM "Doctor" d
  WHERE d."userId" = public.lifelink_current_user_id()
  LIMIT 1;
$$;

-- -----------------------------------------------------------------------------
-- 2. Reconcile Legacy Overly Permissive Policies
-- -----------------------------------------------------------------------------

-- Drop blanket telemetry read policy that bypassed live_ambulance_location_scoped_select
DROP POLICY IF EXISTS live_ambulance_location_read ON "LiveAmbulanceLocation";

-- Ensure Hospital directory public read only exposes VERIFIED hospitals (or own/SUPER_ADMIN)
ALTER TABLE "Hospital" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS public_hospital_read ON "Hospital";
CREATE POLICY public_hospital_read ON "Hospital"
  FOR SELECT
  USING (
    "verificationState" = 'VERIFIED'
    OR "adminUserId" = public.lifelink_current_user_id()
    OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
  );

-- Scope Ambulance SELECT strictly: NEVER grant blanket OPERATOR_ADMIN read across all fleets
ALTER TABLE "Ambulance" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ambulance_scoped_select ON "Ambulance";
CREATE POLICY ambulance_scoped_select ON "Ambulance"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "driverId" = public.lifelink_current_user_id()
      OR ("hospitalId" IS NOT NULL AND "hospitalId" = public.lifelink_current_hospital_id())
      OR ("operatorId" IS NOT NULL AND "operatorId" = public.lifelink_current_operator_id())
      OR EXISTS (
        SELECT 1 FROM "EmergencyRequest" er
        WHERE er."ambulanceId" = "Ambulance"."id"
          AND er."patientId" = public.lifelink_current_user_id()
          AND er."status" IN (
            'ACCEPTED', 'ARRIVING', 'AMBULANCE_ARRIVING',
            'PATIENT_PICKED_UP', 'IN_TRANSIT', 'AT_DESTINATION', 'AT_HOSPITAL'
          )
      )
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- HospitalBed contains patientName & patientId; disallow public/cross-hospital SELECT
ALTER TABLE "HospitalBed" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hospital_bed_public_read ON "HospitalBed";
DROP POLICY IF EXISTS hospital_bed_scoped_select ON "HospitalBed";
CREATE POLICY hospital_bed_scoped_select ON "HospitalBed"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Patient Clinical Metrics, Consultations & Chart Audit Logs
-- -----------------------------------------------------------------------------

ALTER TABLE "HealthMetric" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS health_metric_owner_all ON "HealthMetric";
CREATE POLICY health_metric_owner_all ON "HealthMetric"
  FOR ALL
  USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "ConsultationRecord" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS consultation_record_scoped_select ON "ConsultationRecord";
CREATE POLICY consultation_record_scoped_select ON "ConsultationRecord"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "doctorId" = public.lifelink_current_doctor_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS consultation_record_doctor_write ON "ConsultationRecord";
CREATE POLICY consultation_record_doctor_write ON "ConsultationRecord"
  FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      "doctorId" = public.lifelink_current_doctor_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "MedicalRecordAccessAuditLog" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS medical_record_audit_scoped_select ON "MedicalRecordAccessAuditLog";
CREATE POLICY medical_record_audit_scoped_select ON "MedicalRecordAccessAuditLog"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "doctorId" = public.lifelink_current_doctor_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- -----------------------------------------------------------------------------
-- 4. Doctors, Hospital Affiliations, Slots & Appointments
-- -----------------------------------------------------------------------------

ALTER TABLE "Doctor" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS doctor_directory_or_self_select ON "Doctor";
CREATE POLICY doctor_directory_or_self_select ON "Doctor"
  FOR SELECT
  USING (
    ("isActive" = true AND "verificationStatus" IN ('VERIFIED_PARTNER', 'APPROVED', 'VERIFIED'))
    OR "userId" = public.lifelink_current_user_id()
    OR "hospitalId" = public.lifelink_current_hospital_id()
    OR public.lifelink_current_user_role() IN ('SUPER_ADMIN', 'VERIFICATION_ADMIN')
  );

DROP POLICY IF EXISTS doctor_self_update ON "Doctor";
CREATE POLICY doctor_self_update ON "Doctor"
  FOR UPDATE
  USING (
    auth.uid() IS NOT NULL AND (
      "userId" = public.lifelink_current_user_id()
      OR "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "HospitalDoctor" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hospital_doctor_scoped_select ON "HospitalDoctor";
CREATE POLICY hospital_doctor_scoped_select ON "HospitalDoctor"
  FOR SELECT
  USING (
    "affiliationStatus" = 'APPROVED'
    OR "hospitalId" = public.lifelink_current_hospital_id()
    OR "doctorId" = public.lifelink_current_doctor_id()
    OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
  );

DROP POLICY IF EXISTS hospital_doctor_scoped_write ON "HospitalDoctor";
CREATE POLICY hospital_doctor_scoped_write ON "HospitalDoctor"
  FOR ALL
  USING (
    auth.uid() IS NOT NULL AND (
      "hospitalId" = public.lifelink_current_hospital_id()
      OR "doctorId" = public.lifelink_current_doctor_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "DoctorSlot" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS doctor_slot_public_select ON "DoctorSlot";
CREATE POLICY doctor_slot_public_select ON "DoctorSlot"
  FOR SELECT
  USING (
    ("isBlocked" = false AND EXISTS (
      SELECT 1 FROM "Doctor" d WHERE d.id = "DoctorSlot"."doctorId" AND d."isActive" = true
    ))
    OR "doctorId" = public.lifelink_current_doctor_id()
    OR EXISTS (
      SELECT 1 FROM "Doctor" d
      LEFT JOIN "HospitalDoctor" hd ON hd."doctorId" = d.id AND hd."affiliationStatus" = 'APPROVED'
      WHERE d.id = "DoctorSlot"."doctorId"
        AND (d."hospitalId" = public.lifelink_current_hospital_id()
             OR hd."hospitalId" = public.lifelink_current_hospital_id())
    )
    OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
  );

DROP POLICY IF EXISTS doctor_slot_scoped_write ON "DoctorSlot";
CREATE POLICY doctor_slot_scoped_write ON "DoctorSlot"
  FOR ALL
  USING (
    auth.uid() IS NOT NULL AND (
      "doctorId" = public.lifelink_current_doctor_id()
      OR EXISTS (
        SELECT 1 FROM "Doctor" d
        LEFT JOIN "HospitalDoctor" hd ON hd."doctorId" = d.id AND hd."affiliationStatus" = 'APPROVED'
        WHERE d.id = "DoctorSlot"."doctorId"
          AND (d."hospitalId" = public.lifelink_current_hospital_id()
               OR hd."hospitalId" = public.lifelink_current_hospital_id())
      )
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "Appointment" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS appointment_scoped_select ON "Appointment";
CREATE POLICY appointment_scoped_select ON "Appointment"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "doctorId" = public.lifelink_current_doctor_id()
      OR "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS appointment_patient_insert ON "Appointment";
CREATE POLICY appointment_patient_insert ON "Appointment"
  FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS appointment_participant_update ON "Appointment";
CREATE POLICY appointment_participant_update ON "Appointment"
  FOR UPDATE
  USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "doctorId" = public.lifelink_current_doctor_id()
      OR "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "AppointmentAuditLog" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS appointment_audit_scoped_select ON "AppointmentAuditLog";
CREATE POLICY appointment_audit_scoped_select ON "AppointmentAuditLog"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "doctorId" = public.lifelink_current_doctor_id()
      OR "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- -----------------------------------------------------------------------------
-- 5. Hospital Bookings, Queues & Capacity Audit Logs
-- -----------------------------------------------------------------------------

ALTER TABLE "HospitalBooking" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hospital_booking_scoped_select ON "HospitalBooking";
CREATE POLICY hospital_booking_scoped_select ON "HospitalBooking"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS hospital_booking_scoped_insert ON "HospitalBooking";
CREATE POLICY hospital_booking_scoped_insert ON "HospitalBooking"
  FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS hospital_booking_hospital_update ON "HospitalBooking";
CREATE POLICY hospital_booking_hospital_update ON "HospitalBooking"
  FOR UPDATE
  USING (
    auth.uid() IS NOT NULL AND (
      "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "QueueEntry" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS queue_entry_scoped_select ON "QueueEntry";
CREATE POLICY queue_entry_scoped_select ON "QueueEntry"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS queue_entry_scoped_write ON "QueueEntry";
CREATE POLICY queue_entry_scoped_write ON "QueueEntry"
  FOR ALL
  USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "HospitalCapacityAuditLog" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hospital_capacity_audit_scoped_select ON "HospitalCapacityAuditLog";
CREATE POLICY hospital_capacity_audit_scoped_select ON "HospitalCapacityAuditLog"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "hospitalId" = public.lifelink_current_hospital_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- -----------------------------------------------------------------------------
-- 6. Notifications & Patient Emergency Trip Shares
-- -----------------------------------------------------------------------------

ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notification_owner_all ON "Notification";
CREATE POLICY notification_owner_all ON "Notification"
  FOR ALL
  USING (
    auth.uid() IS NOT NULL AND (
      "recipientId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      "recipientId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "EmergencyTripShare" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS emergency_trip_share_owner_all ON "EmergencyTripShare";
CREATE POLICY emergency_trip_share_owner_all ON "EmergencyTripShare"
  FOR ALL
  USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "EmergencyTripShareAuditLog" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS emergency_trip_share_audit_owner_select ON "EmergencyTripShareAuditLog";
CREATE POLICY emergency_trip_share_audit_owner_select ON "EmergencyTripShareAuditLog"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "patientId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

-- -----------------------------------------------------------------------------
-- 7. Operators, Driver Assignments & Service Areas
-- -----------------------------------------------------------------------------

ALTER TABLE "AmbulanceOperator" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ambulance_operator_scoped_select ON "AmbulanceOperator";
CREATE POLICY ambulance_operator_scoped_select ON "AmbulanceOperator"
  FOR SELECT
  USING (
    "verificationState" = 'VERIFIED'
    OR "adminUserId" = public.lifelink_current_user_id()
    OR public.lifelink_current_user_role() IN ('SUPER_ADMIN', 'VERIFICATION_ADMIN')
  );

DROP POLICY IF EXISTS ambulance_operator_owner_update ON "AmbulanceOperator";
CREATE POLICY ambulance_operator_owner_update ON "AmbulanceOperator"
  FOR UPDATE
  USING (
    auth.uid() IS NOT NULL AND (
      "adminUserId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "DriverVehicleAssignment" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS driver_vehicle_assignment_scoped_select ON "DriverVehicleAssignment";
CREATE POLICY driver_vehicle_assignment_scoped_select ON "DriverVehicleAssignment"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "driverId" = public.lifelink_current_user_id()
      OR EXISTS (
        SELECT 1 FROM "Ambulance" a
        WHERE a.id = "DriverVehicleAssignment"."ambulanceId"
          AND (a."hospitalId" = public.lifelink_current_hospital_id()
               OR a."operatorId" = public.lifelink_current_operator_id())
      )
      OR public.lifelink_current_user_role() = 'SUPER_ADMIN'
    )
  );

ALTER TABLE "ServiceArea" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_area_public_read ON "ServiceArea";
CREATE POLICY service_area_public_read ON "ServiceArea"
  FOR SELECT
  USING (true);

-- -----------------------------------------------------------------------------
-- 8. Admin Logs, Verification, Disputes & Onboarding Applications
-- -----------------------------------------------------------------------------

ALTER TABLE "ActivityLog" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS activity_log_super_admin_only ON "ActivityLog";
CREATE POLICY activity_log_super_admin_only ON "ActivityLog"
  FOR ALL
  USING (
    auth.uid() IS NOT NULL AND public.lifelink_current_user_role() = 'SUPER_ADMIN'
  );

ALTER TABLE "VerificationAuditLog" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS verification_audit_admin_select ON "VerificationAuditLog";
CREATE POLICY verification_audit_admin_select ON "VerificationAuditLog"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "actorId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() IN ('SUPER_ADMIN', 'VERIFICATION_ADMIN')
    )
  );

ALTER TABLE "VerificationDispute" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS verification_dispute_scoped_select ON "VerificationDispute";
CREATE POLICY verification_dispute_scoped_select ON "VerificationDispute"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "applicantId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() IN ('SUPER_ADMIN', 'VERIFICATION_ADMIN')
    )
  );

DROP POLICY IF EXISTS verification_dispute_owner_insert ON "VerificationDispute";
CREATE POLICY verification_dispute_owner_insert ON "VerificationDispute"
  FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      "applicantId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() IN ('SUPER_ADMIN', 'VERIFICATION_ADMIN')
    )
  );

ALTER TABLE "HospitalOnboardingApplication" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hospital_onboarding_scoped_select ON "HospitalOnboardingApplication";
CREATE POLICY hospital_onboarding_scoped_select ON "HospitalOnboardingApplication"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "applicantUserId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() IN ('SUPER_ADMIN', 'VERIFICATION_ADMIN')
    )
  );

ALTER TABLE "OperatorOnboardingApplication" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS operator_onboarding_scoped_select ON "OperatorOnboardingApplication";
CREATE POLICY operator_onboarding_scoped_select ON "OperatorOnboardingApplication"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "applicantUserId" = public.lifelink_current_user_id()
      OR public.lifelink_current_user_role() IN ('SUPER_ADMIN', 'VERIFICATION_ADMIN')
    )
  );

ALTER TABLE "DriverVerificationApplication" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS driver_verification_app_scoped_select ON "DriverVerificationApplication";
CREATE POLICY driver_verification_app_scoped_select ON "DriverVerificationApplication"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "driverUserId" = public.lifelink_current_user_id()
      OR "organizationId" = public.lifelink_current_hospital_id()
      OR "organizationId" = public.lifelink_current_operator_id()
      OR public.lifelink_current_user_role() IN ('SUPER_ADMIN', 'VERIFICATION_ADMIN')
    )
  );

ALTER TABLE "PilotActivationChecklist" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pilot_activation_scoped_select ON "PilotActivationChecklist";
CREATE POLICY pilot_activation_scoped_select ON "PilotActivationChecklist"
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL AND (
      "organizationId" = public.lifelink_current_hospital_id()
      OR "organizationId" = public.lifelink_current_operator_id()
      OR public.lifelink_current_user_role() IN ('SUPER_ADMIN', 'VERIFICATION_ADMIN')
    )
  );

COMMIT;
