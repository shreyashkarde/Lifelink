-- CreateEnum
DO $$
BEGIN
CREATE TYPE "Role" AS ENUM ('PATIENT', 'DRIVER', 'ADMIN_HOSPITAL', 'SUPER_ADMIN', 'OPERATOR_ADMIN', 'DOCTOR');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "VerificationState" AS ENUM ('NOT_SUBMITTED', 'PENDING_REVIEW', 'NEEDS_CORRECTION', 'VERIFIED', 'REJECTED', 'SUSPENDED', 'EXPIRED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "RequestStatus" AS ENUM ('PENDING', 'REQUESTED', 'VALIDATING', 'SEARCHING', 'OFFERED', 'ACCEPTED', 'ARRIVING', 'AMBULANCE_ARRIVING', 'PATIENT_PICKED_UP', 'IN_TRANSIT', 'AT_HOSPITAL', 'AT_DESTINATION', 'COMPLETED', 'CANCELLED', 'REJECTED', 'NO_ELIGIBLE_AMBULANCE', 'EXPIRED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "DispatchAttemptStatus" AS ENUM ('OFFERED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "TripLifecycleStatus" AS ENUM ('ACCEPTED', 'AMBULANCE_ARRIVING', 'PATIENT_PICKED_UP', 'IN_TRANSIT', 'AT_DESTINATION', 'COMPLETED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "AmbulanceType" AS ENUM ('BASIC_LIFE_SUPPORT', 'ADVANCED_LIFE_SUPPORT', 'OXYGEN_SUPPORT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "TripType" AS ENUM ('SOS', 'STANDARD');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "BedStatus" AS ENUM ('AVAILABLE', 'OCCUPIED', 'CLEANING', 'MAINTENANCE', 'RESERVED', 'UNAVAILABLE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "WardType" AS ENUM ('ICU', 'EMERGENCY_ER', 'TRAUMA', 'GENERAL_WARD', 'PEDIATRIC', 'SURGICAL', 'OBSERVATION');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "BookingType" AS ENUM ('EMERGENCY_ADMISSION', 'OPD_CONSULTATION', 'BED_RESERVATION', 'SCHEDULED_SURGERY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'ADMITTED', 'COMPLETED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "TriageLevel" AS ENUM ('RED_CRITICAL', 'YELLOW_URGENT', 'GREEN_ROUTINE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "DataProvenance" AS ENUM ('PATIENT_REPORTED', 'VERIFIED_CLINICAL', 'UNKNOWN');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "EmergencyAccessType" AS ENUM ('ACTIVE_DISPATCH_TRIAGE', 'BREAK_GLASS_QR', 'PATIENT_DIRECT_VIEW', 'PUBLIC_QR_SAFETY_CARD', 'HOSPITAL_ADMISSION_TRIAGE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "QueueStatus" AS ENUM ('WAITING', 'IN_CONSULTATION', 'COMPLETED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "QueuePriority" AS ENUM ('STANDARD', 'HIGH', 'EMERGENCY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "RegistrationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "AppointmentStatus" AS ENUM ('BOOKED', 'CONFIRMED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'RESCHEDULED', 'NO_SHOW');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP', 'SOCKET', 'SMS', 'EMAIL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'QUEUED', 'PROCESSING', 'ATTEMPTED', 'DELIVERED', 'FAILED', 'UNKNOWN', 'EXPIRED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "phone" TEXT,
    "isPhoneVerified" BOOLEAN NOT NULL DEFAULT false,
    "isEmailVerified" BOOLEAN NOT NULL DEFAULT false,
    "verificationMethod" TEXT DEFAULT 'EMAIL',
    "googleId" TEXT,
    "supabaseId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isSuspended" BOOLEAN NOT NULL DEFAULT false,
    "hospitalId" TEXT,
    "operatorId" TEXT,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "email" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordHash" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "role" "Role";
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phone" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isPhoneVerified" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isEmailVerified" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "verificationMethod" TEXT DEFAULT 'EMAIL';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "googleId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "supabaseId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isSuspended" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "operatorId" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "PatientProfile" (
    "userId" TEXT NOT NULL,
    "bloodGroup" TEXT DEFAULT 'UNKNOWN',
    "bloodGroupProvenance" "DataProvenance" NOT NULL DEFAULT 'PATIENT_REPORTED',
    "allergies" TEXT,
    "allergiesProvenance" "DataProvenance" NOT NULL DEFAULT 'PATIENT_REPORTED',
    "medicalConditions" TEXT,
    "medicalConditionsProvenance" "DataProvenance" NOT NULL DEFAULT 'PATIENT_REPORTED',
    "currentMedications" TEXT,
    "medicationsProvenance" "DataProvenance" NOT NULL DEFAULT 'PATIENT_REPORTED',
    "emergencyContactName" TEXT,
    "emergencyContactPhone" TEXT,
    "medicalNotes" TEXT,
    "customAlertMessage" TEXT,
    "organDonorStatus" TEXT,
    "preferredHospital" TEXT,
    "consentEmergencySharing" BOOLEAN NOT NULL DEFAULT true,
    "emergencyAccessToken" TEXT,
    "tokenGeneratedAt" TIMESTAMP(3),
    "verifiedBy" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PatientProfile_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "bloodGroup" TEXT DEFAULT 'UNKNOWN';
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "bloodGroupProvenance" "DataProvenance" NOT NULL DEFAULT 'PATIENT_REPORTED';
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "allergies" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "allergiesProvenance" "DataProvenance" NOT NULL DEFAULT 'PATIENT_REPORTED';
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "medicalConditions" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "medicalConditionsProvenance" "DataProvenance" NOT NULL DEFAULT 'PATIENT_REPORTED';
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "currentMedications" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "medicationsProvenance" "DataProvenance" NOT NULL DEFAULT 'PATIENT_REPORTED';
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "emergencyContactName" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "emergencyContactPhone" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "medicalNotes" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "customAlertMessage" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "organDonorStatus" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "preferredHospital" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "consentEmergencySharing" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "emergencyAccessToken" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "tokenGeneratedAt" TIMESTAMP(3);
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "verifiedBy" TEXT;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3);
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "EmergencyHealthAccessLog" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "accessorId" TEXT,
    "accessorRole" TEXT NOT NULL,
    "accessorName" TEXT,
    "organization" TEXT,
    "accessType" "EmergencyAccessType" NOT NULL,
    "accessReason" TEXT,
    "lawfulBasis" TEXT NOT NULL DEFAULT 'CONSENT_DPDP_ACT_2023',
    "fieldsAccessed" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmergencyHealthAccessLog_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "accessorId" TEXT;
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "accessorRole" TEXT;
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "accessorName" TEXT;
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "organization" TEXT;
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "accessType" "EmergencyAccessType";
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "accessReason" TEXT;
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "lawfulBasis" TEXT NOT NULL DEFAULT 'CONSENT_DPDP_ACT_2023';
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "fieldsAccessed" JSONB;
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "ipAddress" TEXT;
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "userAgent" TEXT;
ALTER TABLE "EmergencyHealthAccessLog" ADD COLUMN IF NOT EXISTS "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "Ambulance" (
    "id" TEXT NOT NULL,
    "driverId" TEXT,
    "vehicleNumber" TEXT NOT NULL,
    "ambulanceType" "AmbulanceType" NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT false,
    "currentLat" DOUBLE PRECISION NOT NULL,
    "currentLng" DOUBLE PRECISION NOT NULL,
    "lastUpdated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hospitalId" TEXT,
    "operatorId" TEXT,
    "licenseNumber" TEXT,
    "licenseDoc" TEXT,
    "registrationDoc" TEXT,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "verificationState" "VerificationState" NOT NULL DEFAULT 'PENDING_REVIEW',
    "maintenanceStatus" TEXT NOT NULL DEFAULT 'GOOD',
    "movementStatus" TEXT NOT NULL DEFAULT 'STOPPED',
    "speedKmH" DOUBLE PRECISION DEFAULT 0,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Ambulance_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "driverId" TEXT;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "vehicleNumber" TEXT;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "ambulanceType" "AmbulanceType";
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "isAvailable" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "currentLat" DOUBLE PRECISION;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "currentLng" DOUBLE PRECISION;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "lastUpdated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "operatorId" TEXT;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "licenseNumber" TEXT;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "licenseDoc" TEXT;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "registrationDoc" TEXT;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "verificationState" "VerificationState" NOT NULL DEFAULT 'PENDING_REVIEW';
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "maintenanceStatus" TEXT NOT NULL DEFAULT 'GOOD';
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "movementStatus" TEXT NOT NULL DEFAULT 'STOPPED';
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "speedKmH" DOUBLE PRECISION DEFAULT 0;
ALTER TABLE "Ambulance" ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE IF NOT EXISTS "Hospital" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "contactNumber" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT 'Nagpur',
    "state" TEXT NOT NULL DEFAULT 'Maharashtra',
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "availableBeds" INTEGER NOT NULL DEFAULT 0,
    "totalBeds" INTEGER NOT NULL DEFAULT 0,
    "capacityLastUpdated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "configuredCategories" JSONB,
    "verificationState" "VerificationState" NOT NULL DEFAULT 'PENDING_REVIEW',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "aliases" JSONB,
    "locality" TEXT,
    "specialties" JSONB,
    "website" TEXT,
    "sourceUrl" TEXT,

    CONSTRAINT "Hospital_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "contactNumber" TEXT;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'Nagpur';
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'Maharashtra';
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "lat" DOUBLE PRECISION;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "lng" DOUBLE PRECISION;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "adminUserId" TEXT;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "availableBeds" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "totalBeds" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "capacityLastUpdated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "configuredCategories" JSONB;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "verificationState" "VerificationState" NOT NULL DEFAULT 'PENDING_REVIEW';
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "aliases" JSONB;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "locality" TEXT;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "specialties" JSONB;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "website" TEXT;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "sourceUrl" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "AmbulanceOperator" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tradeLicense" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT 'Nagpur',
    "state" TEXT NOT NULL DEFAULT 'Maharashtra',
    "address" TEXT NOT NULL,
    "verificationState" "VerificationState" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "adminUserId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AmbulanceOperator_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "tradeLicense" TEXT;
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "contactPhone" TEXT;
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "email" TEXT;
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'Nagpur';
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'Maharashtra';
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "verificationState" "VerificationState" NOT NULL DEFAULT 'PENDING_REVIEW';
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "reviewedBy" TEXT;
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "adminUserId" TEXT;
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "AmbulanceOperator" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriverProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "licenseNumber" TEXT NOT NULL,
    "licenseExpiry" TIMESTAMP(3),
    "verificationState" "VerificationState" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNotes" TEXT,
    "reviewMethod" TEXT,
    "organizationType" TEXT,
    "hospitalId" TEXT,
    "operatorId" TEXT,
    "membershipStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "isDispatchEligible" BOOLEAN NOT NULL DEFAULT false,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriverProfile_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "licenseNumber" TEXT;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "licenseExpiry" TIMESTAMP(3);
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "verificationState" "VerificationState" NOT NULL DEFAULT 'PENDING_REVIEW';
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "reviewedBy" TEXT;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "reviewNotes" TEXT;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "reviewMethod" TEXT;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "organizationType" TEXT;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "operatorId" TEXT;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "membershipStatus" TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "isDispatchEligible" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DriverProfile" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriverVehicleAssignment" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "ambulanceId" TEXT NOT NULL,
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassignedAt" TIMESTAMP(3),

    CONSTRAINT "DriverVehicleAssignment_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DriverVehicleAssignment" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "DriverVehicleAssignment" ADD COLUMN IF NOT EXISTS "driverId" TEXT;
ALTER TABLE "DriverVehicleAssignment" ADD COLUMN IF NOT EXISTS "ambulanceId" TEXT;
ALTER TABLE "DriverVehicleAssignment" ADD COLUMN IF NOT EXISTS "isCurrent" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "DriverVehicleAssignment" ADD COLUMN IF NOT EXISTS "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DriverVehicleAssignment" ADD COLUMN IF NOT EXISTS "unassignedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "VerificationAuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetEntityType" TEXT NOT NULL,
    "targetEntityId" TEXT NOT NULL,
    "previousState" TEXT,
    "newState" TEXT NOT NULL,
    "reviewMethod" TEXT NOT NULL,
    "notes" TEXT,
    "isSimulated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationAuditLog_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "VerificationAuditLog" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "VerificationAuditLog" ADD COLUMN IF NOT EXISTS "actorId" TEXT;
ALTER TABLE "VerificationAuditLog" ADD COLUMN IF NOT EXISTS "action" TEXT;
ALTER TABLE "VerificationAuditLog" ADD COLUMN IF NOT EXISTS "targetEntityType" TEXT;
ALTER TABLE "VerificationAuditLog" ADD COLUMN IF NOT EXISTS "targetEntityId" TEXT;
ALTER TABLE "VerificationAuditLog" ADD COLUMN IF NOT EXISTS "previousState" TEXT;
ALTER TABLE "VerificationAuditLog" ADD COLUMN IF NOT EXISTS "newState" TEXT;
ALTER TABLE "VerificationAuditLog" ADD COLUMN IF NOT EXISTS "reviewMethod" TEXT;
ALTER TABLE "VerificationAuditLog" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "VerificationAuditLog" ADD COLUMN IF NOT EXISTS "isSimulated" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "VerificationAuditLog" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "HospitalBed" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "bedNumber" TEXT NOT NULL,
    "ward" "WardType" NOT NULL DEFAULT 'EMERGENCY_ER',
    "category" TEXT,
    "status" "BedStatus" NOT NULL DEFAULT 'AVAILABLE',
    "patientName" TEXT,
    "patientId" TEXT,
    "assignedDoctor" TEXT,
    "cleaningPriority" TEXT,
    "cleanedBy" TEXT,
    "notes" TEXT,
    "admittedAt" TIMESTAMP(3),
    "lastCleanedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HospitalBed_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "bedNumber" TEXT;
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "ward" "WardType" NOT NULL DEFAULT 'EMERGENCY_ER';
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "category" TEXT;
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "status" "BedStatus" NOT NULL DEFAULT 'AVAILABLE';
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "patientName" TEXT;
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "assignedDoctor" TEXT;
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "cleaningPriority" TEXT;
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "cleanedBy" TEXT;
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "admittedAt" TIMESTAMP(3);
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "lastCleanedAt" TIMESTAMP(3);
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "HospitalBed" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "HospitalBooking" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "patientId" TEXT,
    "patientName" TEXT NOT NULL,
    "patientPhone" TEXT NOT NULL,
    "bookingType" "BookingType" NOT NULL DEFAULT 'EMERGENCY_ADMISSION',
    "department" TEXT NOT NULL,
    "doctorName" TEXT,
    "scheduledDate" TIMESTAMP(3),
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "triageLevel" "TriageLevel" NOT NULL DEFAULT 'YELLOW_URGENT',
    "symptoms" TEXT,
    "assignedBedId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HospitalBooking_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "patientName" TEXT;
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "patientPhone" TEXT;
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "bookingType" "BookingType" NOT NULL DEFAULT 'EMERGENCY_ADMISSION';
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "department" TEXT;
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "doctorName" TEXT;
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "scheduledDate" TIMESTAMP(3);
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "status" "BookingStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "triageLevel" "TriageLevel" NOT NULL DEFAULT 'YELLOW_URGENT';
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "symptoms" TEXT;
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "assignedBedId" TEXT;
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "HospitalBooking" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "EmergencyRequest" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "driverId" TEXT,
    "hospitalId" TEXT,
    "ambulanceId" TEXT,
    "operatorId" TEXT,
    "pickupLat" DOUBLE PRECISION NOT NULL,
    "pickupLng" DOUBLE PRECISION NOT NULL,
    "pickupAccuracyMeters" DOUBLE PRECISION,
    "pickupAddress" TEXT,
    "destinationLat" DOUBLE PRECISION,
    "destinationLng" DOUBLE PRECISION,
    "destinationAddress" TEXT,
    "idempotencyKey" TEXT,
    "hospitalAcknowledgedAt" TIMESTAMP(3),
    "hospitalAcknowledgedBy" TEXT,
    "hospitalHandoverStatus" TEXT,
    "status" "RequestStatus" NOT NULL DEFAULT 'REQUESTED',
    "tripType" "TripType" NOT NULL DEFAULT 'SOS',
    "category" TEXT,
    "urgencyLevel" TEXT,
    "requiredAmbulanceType" "AmbulanceType" NOT NULL DEFAULT 'BASIC_LIFE_SUPPORT',
    "etaMinutes" INTEGER,
    "assignedBay" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "isGuest" BOOLEAN NOT NULL DEFAULT false,
    "guestTokenHash" TEXT,
    "guestExpiresAt" TIMESTAMP(3),
    "guestContactName" TEXT,
    "guestContactPhone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "EmergencyRequest_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "driverId" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "ambulanceId" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "operatorId" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "pickupLat" DOUBLE PRECISION;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "pickupLng" DOUBLE PRECISION;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "pickupAccuracyMeters" DOUBLE PRECISION;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "pickupAddress" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "destinationLat" DOUBLE PRECISION;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "destinationLng" DOUBLE PRECISION;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "destinationAddress" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "hospitalAcknowledgedAt" TIMESTAMP(3);
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "hospitalAcknowledgedBy" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "hospitalHandoverStatus" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "status" "RequestStatus" NOT NULL DEFAULT 'REQUESTED';
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "tripType" "TripType" NOT NULL DEFAULT 'SOS';
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "category" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "urgencyLevel" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "requiredAmbulanceType" "AmbulanceType" NOT NULL DEFAULT 'BASIC_LIFE_SUPPORT';
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "etaMinutes" INTEGER;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "assignedBay" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "isGuest" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "guestTokenHash" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "guestExpiresAt" TIMESTAMP(3);
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "guestContactName" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "guestContactPhone" TEXT;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);
ALTER TABLE "EmergencyRequest" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ServiceArea" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT 'Nagpur',
    "state" TEXT NOT NULL DEFAULT 'Maharashtra',
    "country" TEXT NOT NULL DEFAULT 'India',
    "centerLat" DOUBLE PRECISION NOT NULL DEFAULT 21.1458,
    "centerLng" DOUBLE PRECISION NOT NULL DEFAULT 79.0882,
    "radiusKm" DOUBLE PRECISION NOT NULL DEFAULT 30.0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPilot" BOOLEAN NOT NULL DEFAULT true,
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceArea_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'Nagpur';
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'Maharashtra';
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "country" TEXT NOT NULL DEFAULT 'India';
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "centerLat" DOUBLE PRECISION NOT NULL DEFAULT 21.1458;
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "centerLng" DOUBLE PRECISION NOT NULL DEFAULT 79.0882;
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "radiusKm" DOUBLE PRECISION NOT NULL DEFAULT 30.0;
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "isPilot" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "metadata" TEXT;
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "ServiceArea" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DispatchAttempt" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "ambulanceId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "status" "DispatchAttemptStatus" NOT NULL DEFAULT 'OFFERED',
    "distanceKm" DOUBLE PRECISION NOT NULL,
    "isStraightLine" BOOLEAN NOT NULL DEFAULT true,
    "offeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "respondedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DispatchAttempt_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "requestId" TEXT;
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "ambulanceId" TEXT;
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "driverId" TEXT;
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "status" "DispatchAttemptStatus" NOT NULL DEFAULT 'OFFERED';
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "distanceKm" DOUBLE PRECISION;
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "isStraightLine" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "offeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "respondedAt" TIMESTAMP(3);
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DispatchAttempt" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "EmergencyTrip" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "ambulanceId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "hospitalId" TEXT,
    "operatorId" TEXT,
    "pickupLat" DOUBLE PRECISION NOT NULL,
    "pickupLng" DOUBLE PRECISION NOT NULL,
    "pickupAddress" TEXT,
    "destinationLat" DOUBLE PRECISION,
    "destinationLng" DOUBLE PRECISION,
    "destinationAddress" TEXT,
    "status" "TripLifecycleStatus" NOT NULL DEFAULT 'ACCEPTED',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "arrivedAt" TIMESTAMP(3),
    "pickedUpAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmergencyTrip_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "requestId" TEXT;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "ambulanceId" TEXT;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "driverId" TEXT;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "operatorId" TEXT;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "pickupLat" DOUBLE PRECISION;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "pickupLng" DOUBLE PRECISION;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "pickupAddress" TEXT;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "destinationLat" DOUBLE PRECISION;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "destinationLng" DOUBLE PRECISION;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "destinationAddress" TEXT;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "status" "TripLifecycleStatus" NOT NULL DEFAULT 'ACCEPTED';
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "arrivedAt" TIMESTAMP(3);
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "pickedUpAt" TIMESTAMP(3);
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3);
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "cancelReason" TEXT;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "EmergencyTrip" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "EmergencyEvent" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "tripId" TEXT,
    "eventType" TEXT NOT NULL,
    "actorId" TEXT,
    "actorRole" TEXT,
    "previousState" TEXT,
    "newState" TEXT,
    "metadata" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmergencyEvent_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "EmergencyEvent" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "EmergencyEvent" ADD COLUMN IF NOT EXISTS "requestId" TEXT;
ALTER TABLE "EmergencyEvent" ADD COLUMN IF NOT EXISTS "tripId" TEXT;
ALTER TABLE "EmergencyEvent" ADD COLUMN IF NOT EXISTS "eventType" TEXT;
ALTER TABLE "EmergencyEvent" ADD COLUMN IF NOT EXISTS "actorId" TEXT;
ALTER TABLE "EmergencyEvent" ADD COLUMN IF NOT EXISTS "actorRole" TEXT;
ALTER TABLE "EmergencyEvent" ADD COLUMN IF NOT EXISTS "previousState" TEXT;
ALTER TABLE "EmergencyEvent" ADD COLUMN IF NOT EXISTS "newState" TEXT;
ALTER TABLE "EmergencyEvent" ADD COLUMN IF NOT EXISTS "metadata" TEXT;
ALTER TABLE "EmergencyEvent" ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EmergencyEvent" ADD COLUMN IF NOT EXISTS "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "HealthMetric" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "metricType" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "unit" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HealthMetric_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "HealthMetric" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "HealthMetric" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "HealthMetric" ADD COLUMN IF NOT EXISTS "metricType" TEXT;
ALTER TABLE "HealthMetric" ADD COLUMN IF NOT EXISTS "value" DOUBLE PRECISION;
ALTER TABLE "HealthMetric" ADD COLUMN IF NOT EXISTS "unit" TEXT;
ALTER TABLE "HealthMetric" ADD COLUMN IF NOT EXISTS "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "QueueEntry" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "specialty" TEXT NOT NULL,
    "queuePosition" INTEGER NOT NULL,
    "status" "QueueStatus" NOT NULL DEFAULT 'WAITING',
    "priority" "QueuePriority" NOT NULL DEFAULT 'STANDARD',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QueueEntry_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "QueueEntry" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "QueueEntry" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "QueueEntry" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "QueueEntry" ADD COLUMN IF NOT EXISTS "specialty" TEXT;
ALTER TABLE "QueueEntry" ADD COLUMN IF NOT EXISTS "queuePosition" INTEGER;
ALTER TABLE "QueueEntry" ADD COLUMN IF NOT EXISTS "status" "QueueStatus" NOT NULL DEFAULT 'WAITING';
ALTER TABLE "QueueEntry" ADD COLUMN IF NOT EXISTS "priority" "QueuePriority" NOT NULL DEFAULT 'STANDARD';
ALTER TABLE "QueueEntry" ADD COLUMN IF NOT EXISTS "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "ActivityLog" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "metadata" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "ActivityLog" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "ActivityLog" ADD COLUMN IF NOT EXISTS "adminId" TEXT;
ALTER TABLE "ActivityLog" ADD COLUMN IF NOT EXISTS "action" TEXT;
ALTER TABLE "ActivityLog" ADD COLUMN IF NOT EXISTS "metadata" JSONB;
ALTER TABLE "ActivityLog" ADD COLUMN IF NOT EXISTS "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "HospitalRegistration" (
    "id" TEXT NOT NULL,
    "hospitalName" TEXT NOT NULL,
    "services" TEXT NOT NULL,
    "contactNumber" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "status" "RegistrationStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HospitalRegistration_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "hospitalName" TEXT;
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "services" TEXT;
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "contactNumber" TEXT;
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "email" TEXT;
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "passwordHash" TEXT;
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "status" "RegistrationStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "reviewedBy" TEXT;
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "HospitalRegistration" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Doctor" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "hospitalId" TEXT NOT NULL DEFAULT 'fac-gmch-nagpur',
    "name" TEXT NOT NULL,
    "specialization" TEXT NOT NULL,
    "qualifications" TEXT,
    "experienceYears" INTEGER DEFAULT 0,
    "consultationFee" DOUBLE PRECISION DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "unavailableDates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "defaultSlotDuration" INTEGER DEFAULT 15,
    "designation" TEXT,
    "profileUrl" TEXT,
    "imageUrl" TEXT,
    "sourceUrl" TEXT,
    "sourceRetrievedAt" TIMESTAMP(3),
    "verificationStatus" TEXT DEFAULT 'VERIFIED_PARTNER',
    "bookingEnabled" BOOLEAN NOT NULL DEFAULT true,
    "registrationNumber" TEXT,
    "registrationAuthority" TEXT DEFAULT 'Maharashtra Medical Council',
    "professionalAddress" TEXT,
    "clinicAddress" TEXT,
    "bio" TEXT,
    "languagesSpoken" TEXT[] DEFAULT ARRAY['English', 'Hindi']::TEXT[],
    "consultationTypes" TEXT[] DEFAULT ARRAY['IN_PERSON']::TEXT[],
    "publiclyListedContact" TEXT,
    "dataSourceId" TEXT,
    "lastVerifiedAt" TIMESTAMP(3),
    "specialtiesList" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Doctor_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT NOT NULL DEFAULT 'fac-gmch-nagpur';
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "specialization" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "qualifications" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "experienceYears" INTEGER DEFAULT 0;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "consultationFee" DOUBLE PRECISION DEFAULT 0;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "unavailableDates" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "defaultSlotDuration" INTEGER DEFAULT 15;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "designation" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "profileUrl" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "sourceUrl" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "sourceRetrievedAt" TIMESTAMP(3);
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "verificationStatus" TEXT DEFAULT 'VERIFIED_PARTNER';
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "bookingEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "registrationNumber" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "registrationAuthority" TEXT DEFAULT 'Maharashtra Medical Council';
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "professionalAddress" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "clinicAddress" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "bio" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "languagesSpoken" TEXT[] DEFAULT ARRAY['English', 'Hindi']::TEXT[];
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "consultationTypes" TEXT[] DEFAULT ARRAY['IN_PERSON']::TEXT[];
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "publiclyListedContact" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "dataSourceId" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "lastVerifiedAt" TIMESTAMP(3);
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "specialtiesList" JSONB;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "HospitalDoctor" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "affiliationStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "affiliationSource" TEXT NOT NULL DEFAULT 'DOCTOR_REQUEST',
    "department" TEXT,
    "notes" TEXT,
    "sourceUrl" TEXT,
    "lastVerifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HospitalDoctor_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "HospitalDoctor" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "HospitalDoctor" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "HospitalDoctor" ADD COLUMN IF NOT EXISTS "doctorId" TEXT;
ALTER TABLE "HospitalDoctor" ADD COLUMN IF NOT EXISTS "affiliationStatus" TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE "HospitalDoctor" ADD COLUMN IF NOT EXISTS "affiliationSource" TEXT NOT NULL DEFAULT 'DOCTOR_REQUEST';
ALTER TABLE "HospitalDoctor" ADD COLUMN IF NOT EXISTS "department" TEXT;
ALTER TABLE "HospitalDoctor" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "HospitalDoctor" ADD COLUMN IF NOT EXISTS "sourceUrl" TEXT;
ALTER TABLE "HospitalDoctor" ADD COLUMN IF NOT EXISTS "lastVerifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "HospitalDoctor" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "HospitalDoctor" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DoctorSlot" (
    "id" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "maxPatients" INTEGER NOT NULL DEFAULT 5,
    "bookedCount" INTEGER NOT NULL DEFAULT 0,
    "slotDurationMinutes" INTEGER DEFAULT 15,
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "blockedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DoctorSlot_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "doctorId" TEXT;
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "date" TEXT;
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "startTime" TEXT;
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "endTime" TEXT;
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "maxPatients" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "bookedCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "slotDurationMinutes" INTEGER DEFAULT 15;
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "isBlocked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "blockedReason" TEXT;
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DoctorSlot" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Appointment" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "tokenNumber" INTEGER NOT NULL,
    "tokenString" TEXT,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'BOOKED',
    "symptoms" TEXT,
    "notes" TEXT,
    "rescheduledFromSlotId" TEXT,
    "rescheduledAt" TIMESTAMP(3),
    "cancellationReason" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "checkedInAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "doctorId" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "slotId" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "tokenNumber" INTEGER;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "tokenString" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "status" "AppointmentStatus" NOT NULL DEFAULT 'BOOKED';
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "symptoms" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "rescheduledFromSlotId" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "rescheduledAt" TIMESTAMP(3);
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "cancellationReason" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "confirmedAt" TIMESTAMP(3);
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "checkedInAt" TIMESTAMP(3);
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ConsultationRecord" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT,
    "doctorId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "hospitalId" TEXT,
    "diagnosis" TEXT,
    "clinicalNotes" TEXT,
    "symptoms" TEXT,
    "vitals" JSONB,
    "prescriptions" JSONB,
    "followUpDate" TIMESTAMP(3),
    "followUpNotes" TEXT,
    "isEmergency" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsultationRecord_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "appointmentId" TEXT;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "doctorId" TEXT;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "diagnosis" TEXT;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "clinicalNotes" TEXT;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "symptoms" TEXT;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "vitals" JSONB;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "prescriptions" JSONB;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "followUpDate" TIMESTAMP(3);
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "followUpNotes" TEXT;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "isEmergency" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "ConsultationRecord" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "MedicalRecordAccessAuditLog" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "recordType" TEXT NOT NULL,
    "recordId" TEXT,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "ipAddress" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MedicalRecordAccessAuditLog_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "MedicalRecordAccessAuditLog" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "MedicalRecordAccessAuditLog" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "MedicalRecordAccessAuditLog" ADD COLUMN IF NOT EXISTS "doctorId" TEXT;
ALTER TABLE "MedicalRecordAccessAuditLog" ADD COLUMN IF NOT EXISTS "recordType" TEXT;
ALTER TABLE "MedicalRecordAccessAuditLog" ADD COLUMN IF NOT EXISTS "recordId" TEXT;
ALTER TABLE "MedicalRecordAccessAuditLog" ADD COLUMN IF NOT EXISTS "action" TEXT;
ALTER TABLE "MedicalRecordAccessAuditLog" ADD COLUMN IF NOT EXISTS "reason" TEXT;
ALTER TABLE "MedicalRecordAccessAuditLog" ADD COLUMN IF NOT EXISTS "ipAddress" TEXT;
ALTER TABLE "MedicalRecordAccessAuditLog" ADD COLUMN IF NOT EXISTS "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "AppointmentAuditLog" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "doctorId" TEXT,
    "patientId" TEXT,
    "action" TEXT NOT NULL,
    "previousStatus" TEXT,
    "newStatus" TEXT,
    "actorId" TEXT,
    "actorRole" TEXT,
    "actorName" TEXT,
    "reason" TEXT,
    "metadata" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppointmentAuditLog_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "appointmentId" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "doctorId" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "action" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "previousStatus" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "newStatus" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "actorId" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "actorRole" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "actorName" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "reason" TEXT;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "metadata" JSONB;
ALTER TABLE "AppointmentAuditLog" ADD COLUMN IF NOT EXISTS "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "EmergencyContact" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "relation" TEXT,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "canReceiveTripUpdates" BOOLEAN NOT NULL DEFAULT true,
    "notifyOnSos" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmergencyContact_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "phone" TEXT;
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "email" TEXT;
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "relation" TEXT;
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "isVerified" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3);
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "canReceiveTripUpdates" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "notifyOnSos" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "EmergencyContact" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "RefreshToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replacedBy" TEXT,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "RefreshToken" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "RefreshToken" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "RefreshToken" ADD COLUMN IF NOT EXISTS "tokenHash" TEXT;
ALTER TABLE "RefreshToken" ADD COLUMN IF NOT EXISTS "isRevoked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RefreshToken" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "RefreshToken" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "RefreshToken" ADD COLUMN IF NOT EXISTS "replacedBy" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "Notification" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "recipientRole" TEXT,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "channel" "NotificationChannel" NOT NULL DEFAULT 'IN_APP',
    "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "eventSource" TEXT,
    "entityType" TEXT,
    "entityId" TEXT,
    "hospitalId" TEXT,
    "operatorId" TEXT,
    "doctorId" TEXT,
    "data" JSONB,
    "idempotencyKey" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "maxRetries" INTEGER NOT NULL DEFAULT 3,
    "lastError" TEXT,
    "expiresAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "recipientId" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "recipientRole" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "message" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "type" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "priority" TEXT NOT NULL DEFAULT 'NORMAL';
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "channel" "NotificationChannel" NOT NULL DEFAULT 'IN_APP';
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "isRead" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "readAt" TIMESTAMP(3);
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "eventSource" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "entityType" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "entityId" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "operatorId" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "doctorId" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "data" JSONB;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "retryCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "maxRetries" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "lastError" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "deliveredAt" TIMESTAMP(3);
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "HospitalCapacityAuditLog" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "changedById" TEXT NOT NULL,
    "changedByName" TEXT NOT NULL,
    "changedByRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "category" TEXT,
    "previousAvailable" INTEGER NOT NULL,
    "newAvailable" INTEGER NOT NULL,
    "previousTotal" INTEGER NOT NULL,
    "newTotal" INTEGER NOT NULL,
    "previousOccupied" INTEGER,
    "newOccupied" INTEGER,
    "reason" TEXT,
    "metadata" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HospitalCapacityAuditLog_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "changedById" TEXT;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "changedByName" TEXT;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "changedByRole" TEXT;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "action" TEXT;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "category" TEXT;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "previousAvailable" INTEGER;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "newAvailable" INTEGER;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "previousTotal" INTEGER;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "newTotal" INTEGER;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "previousOccupied" INTEGER;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "newOccupied" INTEGER;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "reason" TEXT;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "metadata" JSONB;
ALTER TABLE "HospitalCapacityAuditLog" ADD COLUMN IF NOT EXISTS "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "EmergencyTripShare" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "tripId" TEXT,
    "patientId" TEXT NOT NULL,
    "contactId" TEXT,
    "recipientName" TEXT,
    "recipientPhone" TEXT,
    "recipientEmail" TEXT,
    "shareToken" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "allowLiveLocation" BOOLEAN NOT NULL DEFAULT true,
    "allowDestinationHospital" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmergencyTripShare_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "requestId" TEXT;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "tripId" TEXT;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "contactId" TEXT;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "recipientName" TEXT;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "recipientPhone" TEXT;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "recipientEmail" TEXT;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "shareToken" TEXT;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "allowLiveLocation" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "allowDestinationHospital" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMP(3);
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "revokedReason" TEXT;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "EmergencyTripShare" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "EmergencyTripShareAuditLog" (
    "id" TEXT NOT NULL,
    "shareId" TEXT,
    "shareToken" TEXT,
    "requestId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "actorRole" TEXT,
    "actorName" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "details" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmergencyTripShareAuditLog_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "shareId" TEXT;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "shareToken" TEXT;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "requestId" TEXT;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "action" TEXT;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "actorId" TEXT;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "actorRole" TEXT;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "actorName" TEXT;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "ipAddress" TEXT;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "userAgent" TEXT;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "details" JSONB;
ALTER TABLE "EmergencyTripShareAuditLog" ADD COLUMN IF NOT EXISTS "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "DirectoryFacility" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "alternateNames" JSONB,
    "recordType" TEXT NOT NULL DEFAULT 'HOSPITAL',
    "recordStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
    "facilityType" TEXT NOT NULL,
    "ownership" TEXT NOT NULL,
    "registrationNumber" TEXT,
    "contactNumber" TEXT NOT NULL,
    "rawContactNumber" TEXT,
    "alternateNumber" TEXT,
    "address" TEXT NOT NULL,
    "locality" TEXT,
    "village" TEXT,
    "tehsil" TEXT DEFAULT 'Nagpur Urban',
    "coverageGroup" TEXT DEFAULT 'NAGPUR_CITY',
    "city" TEXT NOT NULL DEFAULT 'Nagpur',
    "district" TEXT NOT NULL DEFAULT 'Nagpur',
    "state" TEXT NOT NULL DEFAULT 'Maharashtra',
    "pincode" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "isGeocoded" BOOLEAN NOT NULL DEFAULT false,
    "coordinateQuality" TEXT,
    "website" TEXT,
    "emergencyHelpline" TEXT,
    "emergencyPhone" TEXT,
    "ambulancePhone" TEXT,
    "publicEmail" TEXT,
    "specialties" JSONB,
    "emergencyServicesClaimed" BOOLEAN NOT NULL DEFAULT false,
    "dataSourceId" TEXT,
    "sourceRecordId" TEXT,
    "sourceUrl" TEXT NOT NULL,
    "sourceType" TEXT,
    "sourceRetrievedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "license" TEXT,
    "permittedUsage" TEXT,
    "dataProvenance" TEXT,
    "dataConfidence" TEXT DEFAULT 'DIRECTORY_LISTED',
    "lastCheckedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "lastVerifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verificationStatus" TEXT NOT NULL DEFAULT 'IMPORTED_SOURCE_FOUND',
    "contactVerificationStatus" TEXT NOT NULL DEFAULT 'NEEDS_VERIFICATION',
    "lastContactVerifiedAt" TIMESTAMP(3),
    "linkStatus" TEXT NOT NULL DEFAULT 'UNLINKED',
    "onboardingStatus" TEXT NOT NULL DEFAULT 'PUBLIC_DIRECTORY_RECORD',
    "contactCheckedAt" TIMESTAMP(3),
    "contactCheckedBy" TEXT,
    "linkedHospitalId" TEXT,
    "reviewNotes" TEXT,
    "isDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "duplicateOfId" TEXT,
    "duplicateGroup" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DirectoryFacility_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "alternateNames" JSONB;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "recordType" TEXT NOT NULL DEFAULT 'HOSPITAL';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "recordStatus" TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "facilityType" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "ownership" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "registrationNumber" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "contactNumber" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "rawContactNumber" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "alternateNumber" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "locality" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "village" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "tehsil" TEXT DEFAULT 'Nagpur Urban';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "coverageGroup" TEXT DEFAULT 'NAGPUR_CITY';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'Nagpur';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "district" TEXT NOT NULL DEFAULT 'Nagpur';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'Maharashtra';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "pincode" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "lat" DOUBLE PRECISION;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "lng" DOUBLE PRECISION;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "isGeocoded" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "coordinateQuality" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "website" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "emergencyHelpline" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "emergencyPhone" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "ambulancePhone" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "publicEmail" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "specialties" JSONB;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "emergencyServicesClaimed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "dataSourceId" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "sourceRecordId" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "sourceUrl" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "sourceType" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "sourceRetrievedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "license" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "permittedUsage" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "dataProvenance" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "dataConfidence" TEXT DEFAULT 'DIRECTORY_LISTED';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "lastCheckedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "lastVerifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "verificationStatus" TEXT NOT NULL DEFAULT 'IMPORTED_SOURCE_FOUND';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "contactVerificationStatus" TEXT NOT NULL DEFAULT 'NEEDS_VERIFICATION';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "lastContactVerifiedAt" TIMESTAMP(3);
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "linkStatus" TEXT NOT NULL DEFAULT 'UNLINKED';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "onboardingStatus" TEXT NOT NULL DEFAULT 'PUBLIC_DIRECTORY_RECORD';
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "contactCheckedAt" TIMESTAMP(3);
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "contactCheckedBy" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "linkedHospitalId" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "reviewNotes" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "isDuplicate" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "duplicateOfId" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "duplicateGroup" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DirectoryFacility" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DirectoryAmbulanceService" (
    "id" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "recordType" TEXT NOT NULL DEFAULT 'AMBULANCE_PROVIDER',
    "recordStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
    "operatorType" TEXT NOT NULL,
    "contactNumber" TEXT NOT NULL,
    "rawContactNumber" TEXT,
    "alternateContact" TEXT,
    "publicBusinessPhone" TEXT,
    "alternatePublicPhone" TEXT,
    "address" TEXT,
    "businessAddress" TEXT,
    "locality" TEXT,
    "village" TEXT,
    "tehsil" TEXT DEFAULT 'Nagpur Urban',
    "coverageGroup" TEXT DEFAULT 'NAGPUR_CITY',
    "city" TEXT NOT NULL DEFAULT 'Nagpur',
    "district" TEXT NOT NULL DEFAULT 'Nagpur',
    "state" TEXT NOT NULL DEFAULT 'Maharashtra',
    "operatingArea" TEXT,
    "serviceArea" TEXT,
    "advertisedServiceTypes" JSONB,
    "advertisedIcuOrVentilatorCapability" BOOLEAN NOT NULL DEFAULT false,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "isGeocoded" BOOLEAN NOT NULL DEFAULT false,
    "coordinateQuality" TEXT,
    "website" TEXT,
    "fleetDescription" TEXT,
    "dataSourceId" TEXT,
    "sourceRecordId" TEXT,
    "sourceUrl" TEXT NOT NULL,
    "sourceType" TEXT,
    "sourceRetrievedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "license" TEXT,
    "dataProvenance" TEXT,
    "dataConfidence" TEXT DEFAULT 'DIRECTORY_LISTED',
    "lastCheckedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "lastVerifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verificationStatus" TEXT NOT NULL DEFAULT 'IMPORTED_SOURCE_FOUND',
    "contactVerificationStatus" TEXT NOT NULL DEFAULT 'NEEDS_VERIFICATION',
    "lastContactVerifiedAt" TIMESTAMP(3),
    "linkStatus" TEXT NOT NULL DEFAULT 'UNLINKED',
    "onboardingStatus" TEXT NOT NULL DEFAULT 'PUBLIC_DIRECTORY_RECORD',
    "contactCheckedAt" TIMESTAMP(3),
    "contactCheckedBy" TEXT,
    "linkedOperatorId" TEXT,
    "linkedHospitalId" TEXT,
    "reviewNotes" TEXT,
    "isDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "duplicateOfId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DirectoryAmbulanceService_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "serviceName" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "recordType" TEXT NOT NULL DEFAULT 'AMBULANCE_PROVIDER';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "recordStatus" TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "operatorType" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "contactNumber" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "rawContactNumber" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "alternateContact" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "publicBusinessPhone" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "alternatePublicPhone" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "businessAddress" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "locality" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "village" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "tehsil" TEXT DEFAULT 'Nagpur Urban';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "coverageGroup" TEXT DEFAULT 'NAGPUR_CITY';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'Nagpur';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "district" TEXT NOT NULL DEFAULT 'Nagpur';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'Maharashtra';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "operatingArea" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "serviceArea" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "advertisedServiceTypes" JSONB;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "advertisedIcuOrVentilatorCapability" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "lat" DOUBLE PRECISION;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "lng" DOUBLE PRECISION;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "isGeocoded" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "coordinateQuality" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "website" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "fleetDescription" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "dataSourceId" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "sourceRecordId" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "sourceUrl" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "sourceType" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "sourceRetrievedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "license" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "dataProvenance" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "dataConfidence" TEXT DEFAULT 'DIRECTORY_LISTED';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "lastCheckedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "lastVerifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "verificationStatus" TEXT NOT NULL DEFAULT 'IMPORTED_SOURCE_FOUND';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "contactVerificationStatus" TEXT NOT NULL DEFAULT 'NEEDS_VERIFICATION';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "lastContactVerifiedAt" TIMESTAMP(3);
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "linkStatus" TEXT NOT NULL DEFAULT 'UNLINKED';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "onboardingStatus" TEXT NOT NULL DEFAULT 'PUBLIC_DIRECTORY_RECORD';
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "contactCheckedAt" TIMESTAMP(3);
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "contactCheckedBy" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "linkedOperatorId" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "linkedHospitalId" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "reviewNotes" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "isDuplicate" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "duplicateOfId" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DirectoryAmbulanceService" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DataSource" (
    "id" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "sourceName" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "license" TEXT NOT NULL,
    "permittedUsage" TEXT,
    "retrievalDate" TIMESTAMP(3),
    "sourceUpdateDate" TIMESTAMP(3),
    "updateFrequency" TEXT,
    "ingestionStatus" TEXT NOT NULL DEFAULT 'IDLE',
    "recordsDiscovered" INTEGER NOT NULL DEFAULT 0,
    "recordsImported" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataSource_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "sourceKey" TEXT;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "sourceName" TEXT;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "sourceUrl" TEXT;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "sourceType" TEXT;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "license" TEXT;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "permittedUsage" TEXT;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "retrievalDate" TIMESTAMP(3);
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "sourceUpdateDate" TIMESTAMP(3);
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "updateFrequency" TEXT;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "ingestionStatus" TEXT NOT NULL DEFAULT 'IDLE';
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "recordsDiscovered" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "recordsImported" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "lastError" TEXT;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DataSource" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DirectoryImportLog" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "sourceName" TEXT,
    "entityType" TEXT NOT NULL DEFAULT 'FACILITY',
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "updatedCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "rejectedCount" INTEGER NOT NULL DEFAULT 0,
    "errorDetails" JSONB,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "triggeredBy" TEXT,
    "importStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importCompletedAt" TIMESTAMP(3),

    CONSTRAINT "DirectoryImportLog_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "sourceId" TEXT;
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "sourceName" TEXT;
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "entityType" TEXT NOT NULL DEFAULT 'FACILITY';
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "importedCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "updatedCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "duplicateCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "rejectedCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "errorDetails" JSONB;
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'COMPLETED';
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "triggeredBy" TEXT;
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "importStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DirectoryImportLog" ADD COLUMN IF NOT EXISTS "importCompletedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "HospitalNotification" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'HIGH',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UNACKNOWLEDGED',
    "acknowledgedById" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "handoverStatus" TEXT,
    "metadata" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HospitalNotification_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "requestId" TEXT;
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "eventType" TEXT;
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "severity" TEXT NOT NULL DEFAULT 'HIGH';
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "message" TEXT;
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'UNACKNOWLEDGED';
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "acknowledgedById" TEXT;
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "acknowledgedAt" TIMESTAMP(3);
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "handoverStatus" TEXT;
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "metadata" TEXT;
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "HospitalNotification" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "LiveAmbulanceLocation" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "tripId" TEXT,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "gpsAccuracy" DOUBLE PRECISION,
    "speedKmH" DOUBLE PRECISION,
    "movementStatus" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LiveAmbulanceLocation_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "LiveAmbulanceLocation" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "LiveAmbulanceLocation" ADD COLUMN IF NOT EXISTS "vehicleId" TEXT;
ALTER TABLE "LiveAmbulanceLocation" ADD COLUMN IF NOT EXISTS "tripId" TEXT;
ALTER TABLE "LiveAmbulanceLocation" ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION;
ALTER TABLE "LiveAmbulanceLocation" ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION;
ALTER TABLE "LiveAmbulanceLocation" ADD COLUMN IF NOT EXISTS "gpsAccuracy" DOUBLE PRECISION;
ALTER TABLE "LiveAmbulanceLocation" ADD COLUMN IF NOT EXISTS "speedKmH" DOUBLE PRECISION;
ALTER TABLE "LiveAmbulanceLocation" ADD COLUMN IF NOT EXISTS "movementStatus" TEXT;
ALTER TABLE "LiveAmbulanceLocation" ADD COLUMN IF NOT EXISTS "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "DirectoryReviewIssue" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "issueType" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "suggestedCorrection" JSONB,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "reportedBy" TEXT,
    "resolvedBy" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DirectoryReviewIssue_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "entityType" TEXT;
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "entityId" TEXT;
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "issueType" TEXT;
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "severity" TEXT;
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "suggestedCorrection" JSONB;
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'OPEN';
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "reportedBy" TEXT;
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "resolvedBy" TEXT;
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "resolvedAt" TIMESTAMP(3);
ALTER TABLE "DirectoryReviewIssue" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE IF NOT EXISTS "HospitalOnboardingApplication" (
    "id" TEXT NOT NULL,
    "hospitalName" TEXT NOT NULL,
    "registrationNumber" TEXT NOT NULL,
    "contactPersonName" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT 'Nagpur',
    "district" TEXT NOT NULL DEFAULT 'Nagpur',
    "state" TEXT NOT NULL DEFAULT 'Maharashtra',
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "servicesOffered" JSONB,
    "bedCapacityTotal" INTEGER NOT NULL DEFAULT 0,
    "bedCapacityIcu" INTEGER NOT NULL DEFAULT 0,
    "bedCapacityEr" INTEGER NOT NULL DEFAULT 0,
    "documents" JSONB,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "applicantUserId" TEXT NOT NULL,
    "directoryFacilityId" TEXT,
    "reviewerId" TEXT,
    "reviewerNotes" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HospitalOnboardingApplication_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "hospitalName" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "registrationNumber" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "contactPersonName" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "designation" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "contactPhone" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "email" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'Nagpur';
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "district" TEXT NOT NULL DEFAULT 'Nagpur';
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'Maharashtra';
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "lat" DOUBLE PRECISION;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "lng" DOUBLE PRECISION;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "servicesOffered" JSONB;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "bedCapacityTotal" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "bedCapacityIcu" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "bedCapacityEr" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "documents" JSONB;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'SUBMITTED';
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "applicantUserId" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "directoryFacilityId" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "reviewerId" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "reviewerNotes" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "HospitalOnboardingApplication" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "OperatorOnboardingApplication" (
    "id" TEXT NOT NULL,
    "operatorName" TEXT NOT NULL,
    "tradeLicense" TEXT NOT NULL,
    "contactPersonName" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT 'Nagpur',
    "district" TEXT NOT NULL DEFAULT 'Nagpur',
    "state" TEXT NOT NULL DEFAULT 'Maharashtra',
    "operatingArea" TEXT NOT NULL DEFAULT 'Nagpur District Wide',
    "declaredFleetSize" INTEGER NOT NULL DEFAULT 1,
    "documents" JSONB,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "applicantUserId" TEXT NOT NULL,
    "directoryAmbulanceId" TEXT,
    "reviewerId" TEXT,
    "reviewerNotes" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OperatorOnboardingApplication_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "operatorName" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "tradeLicense" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "contactPersonName" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "designation" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "contactPhone" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "email" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT 'Nagpur';
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "district" TEXT NOT NULL DEFAULT 'Nagpur';
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'Maharashtra';
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "operatingArea" TEXT NOT NULL DEFAULT 'Nagpur District Wide';
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "declaredFleetSize" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "documents" JSONB;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'SUBMITTED';
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "applicantUserId" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "directoryAmbulanceId" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "reviewerId" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "reviewerNotes" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "OperatorOnboardingApplication" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriverVerificationApplication" (
    "id" TEXT NOT NULL,
    "driverUserId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "licenseNumber" TEXT NOT NULL,
    "licenseExpiry" TIMESTAMP(3) NOT NULL,
    "badgeNumber" TEXT,
    "organizationType" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "documents" JSONB,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "reviewerId" TEXT,
    "reviewerNotes" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriverVerificationApplication_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "driverUserId" TEXT;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "fullName" TEXT;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "phone" TEXT;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "licenseNumber" TEXT;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "licenseExpiry" TIMESTAMP(3);
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "badgeNumber" TEXT;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "organizationType" TEXT;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "organizationId" TEXT;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "documents" JSONB;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'SUBMITTED';
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "reviewerId" TEXT;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "reviewerNotes" TEXT;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "reviewedAt" TIMESTAMP(3);
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DriverVerificationApplication" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PilotActivationChecklist" (
    "id" TEXT NOT NULL,
    "organizationType" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "organizationName" TEXT NOT NULL,
    "serviceAreaId" TEXT NOT NULL DEFAULT 'nagpur-pilot-service-area',
    "isOrgApproved" BOOLEAN NOT NULL DEFAULT false,
    "verifiedFleetCount" INTEGER NOT NULL DEFAULT 0,
    "verifiedDriverCount" INTEGER NOT NULL DEFAULT 0,
    "activeAssignmentsCount" INTEGER NOT NULL DEFAULT 0,
    "hasRecentGpsPing" BOOLEAN NOT NULL DEFAULT false,
    "dispatchTestPassed" BOOLEAN NOT NULL DEFAULT false,
    "activationStatus" TEXT NOT NULL DEFAULT 'APPROVED_NOT_ACTIVATED',
    "activatedBy" TEXT,
    "activatedAt" TIMESTAMP(3),
    "deactivatedReason" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PilotActivationChecklist_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "organizationType" TEXT;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "organizationId" TEXT;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "organizationName" TEXT;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "serviceAreaId" TEXT NOT NULL DEFAULT 'nagpur-pilot-service-area';
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "isOrgApproved" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "verifiedFleetCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "verifiedDriverCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "activeAssignmentsCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "hasRecentGpsPing" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "dispatchTestPassed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "activationStatus" TEXT NOT NULL DEFAULT 'APPROVED_NOT_ACTIVATED';
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "activatedBy" TEXT;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "activatedAt" TIMESTAMP(3);
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "deactivatedReason" TEXT;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "PilotActivationChecklist" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "VerificationDispute" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "evidenceDocuments" JSONB,
    "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "resolutionNotes" TEXT,
    "resolvedBy" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VerificationDispute_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "entityType" TEXT;
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "entityId" TEXT;
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "applicantId" TEXT;
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "reason" TEXT;
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "evidenceDocuments" JSONB;
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN';
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "resolutionNotes" TEXT;
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "resolvedBy" TEXT;
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "resolvedAt" TIMESTAMP(3);
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "VerificationDispute" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "UploadedDocument" (
    "id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageProvider" TEXT NOT NULL DEFAULT 'LOCAL_DISK',
    "storageBucket" TEXT,
    "storageKey" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "uploadedByUserId" TEXT NOT NULL,
    "uploadedByUserRole" TEXT NOT NULL,
    "hospitalId" TEXT,
    "operatorId" TEXT,
    "category" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UploadedDocument_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "filename" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "originalName" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "mimeType" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "sizeBytes" INTEGER;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "storageProvider" TEXT NOT NULL DEFAULT 'LOCAL_DISK';
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "storageBucket" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "storageKey" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "fileUrl" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "uploadedByUserId" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "uploadedByUserRole" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "hospitalId" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "operatorId" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "category" TEXT;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "UploadedDocument" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "NaniConversationSession" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "clearedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NaniConversationSession_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "NaniConversationSession" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "NaniConversationSession" ADD COLUMN IF NOT EXISTS "sessionId" TEXT;
ALTER TABLE "NaniConversationSession" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "NaniConversationSession" ADD COLUMN IF NOT EXISTS "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "NaniConversationSession" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "NaniConversationSession" ADD COLUMN IF NOT EXISTS "clearedAt" TIMESTAMP(3);
ALTER TABLE "NaniConversationSession" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "NaniConversationSession" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "NaniConversationMessage" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT,
    "sender" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "sanitizedPrompt" TEXT,
    "language" TEXT,
    "provider" TEXT,
    "isEmergency" BOOLEAN NOT NULL DEFAULT false,
    "toolCall" JSONB,
    "followUpSuggestions" JSONB,
    "actionLinks" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NaniConversationMessage_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "id" TEXT;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "sessionId" TEXT;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "sender" TEXT;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "text" TEXT;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "sanitizedPrompt" TEXT;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "language" TEXT;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "provider" TEXT;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "isEmergency" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "toolCall" JSONB;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "followUpSuggestions" JSONB;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "actionLinks" JSONB;
ALTER TABLE "NaniConversationMessage" ADD COLUMN IF NOT EXISTS "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "User_supabaseId_key" ON "User"("supabaseId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "User_hospitalId_idx" ON "User"("hospitalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "User_operatorId_idx" ON "User"("operatorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "User_isActive_idx" ON "User"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PatientProfile_emergencyAccessToken_key" ON "PatientProfile"("emergencyAccessToken");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyHealthAccessLog_patientId_timestamp_idx" ON "EmergencyHealthAccessLog"("patientId", "timestamp");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyHealthAccessLog_accessorId_idx" ON "EmergencyHealthAccessLog"("accessorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyHealthAccessLog_accessType_idx" ON "EmergencyHealthAccessLog"("accessType");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Ambulance_driverId_key" ON "Ambulance"("driverId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Ambulance_isAvailable_idx" ON "Ambulance"("isAvailable");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Ambulance_verificationState_idx" ON "Ambulance"("verificationState");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Ambulance_hospitalId_idx" ON "Ambulance"("hospitalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Ambulance_operatorId_idx" ON "Ambulance"("operatorId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Hospital_adminUserId_key" ON "Hospital"("adminUserId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Hospital_verificationState_idx" ON "Hospital"("verificationState");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Hospital_city_idx" ON "Hospital"("city");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Hospital_locality_idx" ON "Hospital"("locality");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AmbulanceOperator_adminUserId_key" ON "AmbulanceOperator"("adminUserId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DriverProfile_userId_key" ON "DriverProfile"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriverVehicleAssignment_driverId_idx" ON "DriverVehicleAssignment"("driverId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriverVehicleAssignment_ambulanceId_idx" ON "DriverVehicleAssignment"("ambulanceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VerificationAuditLog_targetEntityType_targetEntityId_idx" ON "VerificationAuditLog"("targetEntityType", "targetEntityId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VerificationAuditLog_actorId_idx" ON "VerificationAuditLog"("actorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalBed_hospitalId_idx" ON "HospitalBed"("hospitalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalBed_status_idx" ON "HospitalBed"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalBed_ward_idx" ON "HospitalBed"("ward");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalBooking_hospitalId_idx" ON "HospitalBooking"("hospitalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalBooking_patientId_idx" ON "HospitalBooking"("patientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalBooking_status_idx" ON "HospitalBooking"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalBooking_bookingType_idx" ON "HospitalBooking"("bookingType");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "EmergencyRequest_idempotencyKey_key" ON "EmergencyRequest"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "EmergencyRequest_guestTokenHash_key" ON "EmergencyRequest"("guestTokenHash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyRequest_patientId_idx" ON "EmergencyRequest"("patientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyRequest_driverId_idx" ON "EmergencyRequest"("driverId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyRequest_hospitalId_idx" ON "EmergencyRequest"("hospitalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyRequest_ambulanceId_idx" ON "EmergencyRequest"("ambulanceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyRequest_operatorId_idx" ON "EmergencyRequest"("operatorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyRequest_hospitalHandoverStatus_idx" ON "EmergencyRequest"("hospitalHandoverStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyRequest_status_idx" ON "EmergencyRequest"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyRequest_createdAt_idx" ON "EmergencyRequest"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DispatchAttempt_requestId_idx" ON "DispatchAttempt"("requestId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DispatchAttempt_ambulanceId_idx" ON "DispatchAttempt"("ambulanceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DispatchAttempt_driverId_idx" ON "DispatchAttempt"("driverId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DispatchAttempt_status_idx" ON "DispatchAttempt"("status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "EmergencyTrip_requestId_key" ON "EmergencyTrip"("requestId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyTrip_ambulanceId_idx" ON "EmergencyTrip"("ambulanceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyTrip_driverId_idx" ON "EmergencyTrip"("driverId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyTrip_status_idx" ON "EmergencyTrip"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyEvent_requestId_idx" ON "EmergencyEvent"("requestId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyEvent_tripId_idx" ON "EmergencyEvent"("tripId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyEvent_eventType_idx" ON "EmergencyEvent"("eventType");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ActivityLog_adminId_idx" ON "ActivityLog"("adminId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ActivityLog_timestamp_idx" ON "ActivityLog"("timestamp");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "HospitalRegistration_email_key" ON "HospitalRegistration"("email");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalRegistration_status_idx" ON "HospitalRegistration"("status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Doctor_userId_key" ON "Doctor"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Doctor_hospitalId_idx" ON "Doctor"("hospitalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Doctor_userId_idx" ON "Doctor"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Doctor_specialization_idx" ON "Doctor"("specialization");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Doctor_isActive_idx" ON "Doctor"("isActive");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Doctor_bookingEnabled_idx" ON "Doctor"("bookingEnabled");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalDoctor_hospitalId_idx" ON "HospitalDoctor"("hospitalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalDoctor_doctorId_idx" ON "HospitalDoctor"("doctorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalDoctor_affiliationStatus_idx" ON "HospitalDoctor"("affiliationStatus");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "HospitalDoctor_hospitalId_doctorId_key" ON "HospitalDoctor"("hospitalId", "doctorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DoctorSlot_doctorId_date_idx" ON "DoctorSlot"("doctorId", "date");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DoctorSlot_doctorId_date_startTime_key" ON "DoctorSlot"("doctorId", "date", "startTime");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Appointment_patientId_idx" ON "Appointment"("patientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Appointment_hospitalId_idx" ON "Appointment"("hospitalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Appointment_doctorId_idx" ON "Appointment"("doctorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Appointment_status_idx" ON "Appointment"("status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Appointment_slotId_tokenNumber_key" ON "Appointment"("slotId", "tokenNumber");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ConsultationRecord_appointmentId_key" ON "ConsultationRecord"("appointmentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ConsultationRecord_doctorId_idx" ON "ConsultationRecord"("doctorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ConsultationRecord_patientId_idx" ON "ConsultationRecord"("patientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ConsultationRecord_hospitalId_idx" ON "ConsultationRecord"("hospitalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ConsultationRecord_createdAt_idx" ON "ConsultationRecord"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MedicalRecordAccessAuditLog_patientId_timestamp_idx" ON "MedicalRecordAccessAuditLog"("patientId", "timestamp");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MedicalRecordAccessAuditLog_doctorId_idx" ON "MedicalRecordAccessAuditLog"("doctorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MedicalRecordAccessAuditLog_timestamp_idx" ON "MedicalRecordAccessAuditLog"("timestamp");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AppointmentAuditLog_appointmentId_idx" ON "AppointmentAuditLog"("appointmentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AppointmentAuditLog_hospitalId_idx" ON "AppointmentAuditLog"("hospitalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AppointmentAuditLog_doctorId_idx" ON "AppointmentAuditLog"("doctorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AppointmentAuditLog_action_idx" ON "AppointmentAuditLog"("action");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AppointmentAuditLog_timestamp_idx" ON "AppointmentAuditLog"("timestamp");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyContact_patientId_idx" ON "EmergencyContact"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RefreshToken_tokenHash_idx" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Notification_idempotencyKey_key" ON "Notification"("idempotencyKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Notification_recipientId_isRead_idx" ON "Notification"("recipientId", "isRead");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Notification_status_idx" ON "Notification"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Notification_type_idx" ON "Notification"("type");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Notification_createdAt_idx" ON "Notification"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalCapacityAuditLog_hospitalId_timestamp_idx" ON "HospitalCapacityAuditLog"("hospitalId", "timestamp");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalCapacityAuditLog_changedById_idx" ON "HospitalCapacityAuditLog"("changedById");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "EmergencyTripShare_shareToken_key" ON "EmergencyTripShare"("shareToken");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyTripShare_requestId_idx" ON "EmergencyTripShare"("requestId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyTripShare_patientId_idx" ON "EmergencyTripShare"("patientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyTripShare_shareToken_idx" ON "EmergencyTripShare"("shareToken");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyTripShare_status_idx" ON "EmergencyTripShare"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyTripShareAuditLog_requestId_timestamp_idx" ON "EmergencyTripShareAuditLog"("requestId", "timestamp");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyTripShareAuditLog_patientId_idx" ON "EmergencyTripShareAuditLog"("patientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyTripShareAuditLog_shareId_idx" ON "EmergencyTripShareAuditLog"("shareId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmergencyTripShareAuditLog_action_idx" ON "EmergencyTripShareAuditLog"("action");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_city_district_idx" ON "DirectoryFacility"("city", "district");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_district_tehsil_idx" ON "DirectoryFacility"("district", "tehsil");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_facilityType_idx" ON "DirectoryFacility"("facilityType");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_recordType_idx" ON "DirectoryFacility"("recordType");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_recordStatus_idx" ON "DirectoryFacility"("recordStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_verificationStatus_idx" ON "DirectoryFacility"("verificationStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_linkStatus_idx" ON "DirectoryFacility"("linkStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_onboardingStatus_idx" ON "DirectoryFacility"("onboardingStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_coverageGroup_idx" ON "DirectoryFacility"("coverageGroup");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_tehsil_idx" ON "DirectoryFacility"("tehsil");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_dataSourceId_idx" ON "DirectoryFacility"("dataSourceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryFacility_sourceRecordId_idx" ON "DirectoryFacility"("sourceRecordId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryAmbulanceService_city_district_idx" ON "DirectoryAmbulanceService"("city", "district");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryAmbulanceService_district_tehsil_idx" ON "DirectoryAmbulanceService"("district", "tehsil");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryAmbulanceService_operatorType_idx" ON "DirectoryAmbulanceService"("operatorType");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryAmbulanceService_recordType_idx" ON "DirectoryAmbulanceService"("recordType");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryAmbulanceService_coverageGroup_idx" ON "DirectoryAmbulanceService"("coverageGroup");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryAmbulanceService_tehsil_idx" ON "DirectoryAmbulanceService"("tehsil");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryAmbulanceService_recordStatus_idx" ON "DirectoryAmbulanceService"("recordStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryAmbulanceService_verificationStatus_idx" ON "DirectoryAmbulanceService"("verificationStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryAmbulanceService_onboardingStatus_idx" ON "DirectoryAmbulanceService"("onboardingStatus");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DataSource_sourceKey_key" ON "DataSource"("sourceKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DataSource_sourceType_idx" ON "DataSource"("sourceType");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DataSource_ingestionStatus_idx" ON "DataSource"("ingestionStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryImportLog_sourceId_idx" ON "DirectoryImportLog"("sourceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryImportLog_status_idx" ON "DirectoryImportLog"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryImportLog_importStartedAt_idx" ON "DirectoryImportLog"("importStartedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalNotification_hospitalId_status_idx" ON "HospitalNotification"("hospitalId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalNotification_requestId_idx" ON "HospitalNotification"("requestId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalNotification_createdAt_idx" ON "HospitalNotification"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LiveAmbulanceLocation_vehicleId_recordedAt_idx" ON "LiveAmbulanceLocation"("vehicleId", "recordedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LiveAmbulanceLocation_tripId_recordedAt_idx" ON "LiveAmbulanceLocation"("tripId", "recordedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryReviewIssue_entityType_entityId_idx" ON "DirectoryReviewIssue"("entityType", "entityId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryReviewIssue_status_idx" ON "DirectoryReviewIssue"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DirectoryReviewIssue_issueType_idx" ON "DirectoryReviewIssue"("issueType");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalOnboardingApplication_status_idx" ON "HospitalOnboardingApplication"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HospitalOnboardingApplication_applicantUserId_idx" ON "HospitalOnboardingApplication"("applicantUserId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "OperatorOnboardingApplication_status_idx" ON "OperatorOnboardingApplication"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "OperatorOnboardingApplication_applicantUserId_idx" ON "OperatorOnboardingApplication"("applicantUserId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriverVerificationApplication_status_idx" ON "DriverVerificationApplication"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriverVerificationApplication_driverUserId_idx" ON "DriverVerificationApplication"("driverUserId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriverVerificationApplication_organizationId_idx" ON "DriverVerificationApplication"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PilotActivationChecklist_organizationId_key" ON "PilotActivationChecklist"("organizationId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PilotActivationChecklist_activationStatus_idx" ON "PilotActivationChecklist"("activationStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PilotActivationChecklist_serviceAreaId_idx" ON "PilotActivationChecklist"("serviceAreaId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VerificationDispute_entityType_entityId_idx" ON "VerificationDispute"("entityType", "entityId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VerificationDispute_applicantId_idx" ON "VerificationDispute"("applicantId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VerificationDispute_status_idx" ON "VerificationDispute"("status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "UploadedDocument_filename_key" ON "UploadedDocument"("filename");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UploadedDocument_uploadedByUserId_idx" ON "UploadedDocument"("uploadedByUserId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UploadedDocument_hospitalId_idx" ON "UploadedDocument"("hospitalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UploadedDocument_operatorId_idx" ON "UploadedDocument"("operatorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "UploadedDocument_deletedAt_idx" ON "UploadedDocument"("deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "NaniConversationSession_sessionId_key" ON "NaniConversationSession"("sessionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "NaniConversationSession_userId_idx" ON "NaniConversationSession"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "NaniConversationSession_expiresAt_idx" ON "NaniConversationSession"("expiresAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "NaniConversationSession_lastActiveAt_idx" ON "NaniConversationSession"("lastActiveAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "NaniConversationMessage_sessionId_idx" ON "NaniConversationMessage"("sessionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "NaniConversationMessage_userId_idx" ON "NaniConversationMessage"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "NaniConversationMessage_timestamp_idx" ON "NaniConversationMessage"("timestamp");

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "User" ADD CONSTRAINT "User_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "User" ADD CONSTRAINT "User_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "AmbulanceOperator"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "PatientProfile" ADD CONSTRAINT "PatientProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyHealthAccessLog" ADD CONSTRAINT "EmergencyHealthAccessLog_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "Ambulance" ADD CONSTRAINT "Ambulance_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "Ambulance" ADD CONSTRAINT "Ambulance_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "Ambulance" ADD CONSTRAINT "Ambulance_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "AmbulanceOperator"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "Hospital" ADD CONSTRAINT "Hospital_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "AmbulanceOperator" ADD CONSTRAINT "AmbulanceOperator_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "DriverProfile" ADD CONSTRAINT "DriverProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "DriverProfile" ADD CONSTRAINT "DriverProfile_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "DriverProfile" ADD CONSTRAINT "DriverProfile_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "AmbulanceOperator"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "DriverVehicleAssignment" ADD CONSTRAINT "DriverVehicleAssignment_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "DriverVehicleAssignment" ADD CONSTRAINT "DriverVehicleAssignment_ambulanceId_fkey" FOREIGN KEY ("ambulanceId") REFERENCES "Ambulance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "HospitalBed" ADD CONSTRAINT "HospitalBed_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "HospitalBooking" ADD CONSTRAINT "HospitalBooking_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "HospitalBooking" ADD CONSTRAINT "HospitalBooking_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "HospitalBooking" ADD CONSTRAINT "HospitalBooking_assignedBedId_fkey" FOREIGN KEY ("assignedBedId") REFERENCES "HospitalBed"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyRequest" ADD CONSTRAINT "EmergencyRequest_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyRequest" ADD CONSTRAINT "EmergencyRequest_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyRequest" ADD CONSTRAINT "EmergencyRequest_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyRequest" ADD CONSTRAINT "EmergencyRequest_ambulanceId_fkey" FOREIGN KEY ("ambulanceId") REFERENCES "Ambulance"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyRequest" ADD CONSTRAINT "EmergencyRequest_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "AmbulanceOperator"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "DispatchAttempt" ADD CONSTRAINT "DispatchAttempt_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "EmergencyRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "DispatchAttempt" ADD CONSTRAINT "DispatchAttempt_ambulanceId_fkey" FOREIGN KEY ("ambulanceId") REFERENCES "Ambulance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "DispatchAttempt" ADD CONSTRAINT "DispatchAttempt_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyTrip" ADD CONSTRAINT "EmergencyTrip_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "EmergencyRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyTrip" ADD CONSTRAINT "EmergencyTrip_ambulanceId_fkey" FOREIGN KEY ("ambulanceId") REFERENCES "Ambulance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyTrip" ADD CONSTRAINT "EmergencyTrip_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyTrip" ADD CONSTRAINT "EmergencyTrip_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyTrip" ADD CONSTRAINT "EmergencyTrip_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "AmbulanceOperator"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyEvent" ADD CONSTRAINT "EmergencyEvent_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "EmergencyRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyEvent" ADD CONSTRAINT "EmergencyEvent_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "EmergencyTrip"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "HealthMetric" ADD CONSTRAINT "HealthMetric_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "QueueEntry" ADD CONSTRAINT "QueueEntry_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "QueueEntry" ADD CONSTRAINT "QueueEntry_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "HospitalDoctor" ADD CONSTRAINT "HospitalDoctor_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "HospitalDoctor" ADD CONSTRAINT "HospitalDoctor_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "DoctorSlot" ADD CONSTRAINT "DoctorSlot_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "DoctorSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "ConsultationRecord" ADD CONSTRAINT "ConsultationRecord_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "ConsultationRecord" ADD CONSTRAINT "ConsultationRecord_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "ConsultationRecord" ADD CONSTRAINT "ConsultationRecord_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "ConsultationRecord" ADD CONSTRAINT "ConsultationRecord_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "AppointmentAuditLog" ADD CONSTRAINT "AppointmentAuditLog_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyContact" ADD CONSTRAINT "EmergencyContact_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "HospitalCapacityAuditLog" ADD CONSTRAINT "HospitalCapacityAuditLog_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "HospitalCapacityAuditLog" ADD CONSTRAINT "HospitalCapacityAuditLog_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyTripShare" ADD CONSTRAINT "EmergencyTripShare_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "EmergencyRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyTripShare" ADD CONSTRAINT "EmergencyTripShare_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyTripShare" ADD CONSTRAINT "EmergencyTripShare_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "EmergencyContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "EmergencyTripShareAuditLog" ADD CONSTRAINT "EmergencyTripShareAuditLog_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "EmergencyTripShare"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "DirectoryImportLog" ADD CONSTRAINT "DirectoryImportLog_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DataSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "HospitalNotification" ADD CONSTRAINT "HospitalNotification_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "HospitalNotification" ADD CONSTRAINT "HospitalNotification_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "EmergencyRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "LiveAmbulanceLocation" ADD CONSTRAINT "LiveAmbulanceLocation_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Ambulance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "VerificationDispute" ADD CONSTRAINT "VerificationDispute_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "UploadedDocument" ADD CONSTRAINT "UploadedDocument_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "NaniConversationSession" ADD CONSTRAINT "NaniConversationSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
ALTER TABLE "NaniConversationMessage" ADD CONSTRAINT "NaniConversationMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "NaniConversationSession"("sessionId") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

