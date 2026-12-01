-- Keep the deployed database aligned with fields already used by the booking
-- and feedback procedures in the Prisma schema.
ALTER TABLE "Appointment"
    ADD COLUMN IF NOT EXISTS "locationName" TEXT,
    ADD COLUMN IF NOT EXISTS "locationAddress" TEXT,
    ADD COLUMN IF NOT EXISTS "locationDirections" TEXT,
    ADD COLUMN IF NOT EXISTS "locationLatitude" DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS "locationLongitude" DOUBLE PRECISION;

ALTER TABLE "Schedule"
    ADD COLUMN IF NOT EXISTS "locationId" TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'Schedule_locationId_fkey'
    ) THEN
        ALTER TABLE "Schedule"
            ADD CONSTRAINT "Schedule_locationId_fkey"
            FOREIGN KEY ("locationId") REFERENCES "ClinicLocation"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ValidationFeedback" (
    "id" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ValidationFeedback_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ValidationFeedback_createdAt_idx"
    ON "ValidationFeedback"("createdAt");
CREATE INDEX IF NOT EXISTS "ValidationFeedback_authorUserId_createdAt_idx"
    ON "ValidationFeedback"("authorUserId", "createdAt");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ValidationFeedback_authorUserId_fkey'
    ) THEN
        ALTER TABLE "ValidationFeedback"
            ADD CONSTRAINT "ValidationFeedback_authorUserId_fkey"
            FOREIGN KEY ("authorUserId") REFERENCES "User"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
