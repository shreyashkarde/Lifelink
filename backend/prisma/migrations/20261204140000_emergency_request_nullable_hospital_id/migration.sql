-- Align PostgreSQL EmergencyRequest.hospitalId nullability with schema.prisma (hospitalId String?)
-- Emergency SOS requests can be created before hospital selection or dispatched via private ambulance operators.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'EmergencyRequest'
          AND column_name = 'hospitalId'
          AND is_nullable = 'NO'
    ) THEN
        ALTER TABLE "EmergencyRequest" ALTER COLUMN "hospitalId" DROP NOT NULL;
    END IF;
END $$;
