-- Additive Guest SOS Session Fields on EmergencyRequest (No destructive changes)
ALTER TABLE "EmergencyRequest"
  ADD COLUMN IF NOT EXISTS "isGuest" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "guestTokenHash" TEXT,
  ADD COLUMN IF NOT EXISTS "guestExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "guestContactName" TEXT,
  ADD COLUMN IF NOT EXISTS "guestContactPhone" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "EmergencyRequest_guestTokenHash_key"
  ON "EmergencyRequest"("guestTokenHash");
