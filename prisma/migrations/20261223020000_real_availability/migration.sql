BEGIN;

DROP INDEX "Schedule_doctorId_dayOfWeek_key";
CREATE INDEX "Schedule_doctorId_dayOfWeek_idx" ON "Schedule"("doctorId", "dayOfWeek");

ALTER TABLE "ClinicLocation"
  ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "directions" TEXT;

-- Older deployments used db push for booking settings. Keep their rows while
-- making this migration applicable on a database built from the SQL history.
CREATE TABLE IF NOT EXISTS "DoctorBookingSettings" (
  "id" TEXT NOT NULL,
  "doctorId" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "supportPhone" TEXT,
  "publicBookingEnabled" BOOLEAN NOT NULL DEFAULT true,
  "autoConfirm" BOOLEAN NOT NULL DEFAULT false,
  "sendConfirmation" BOOLEAN NOT NULL DEFAULT true,
  "inviteAfterConsultation" BOOLEAN NOT NULL DEFAULT true,
  "agendaAdminEnabled" BOOLEAN NOT NULL DEFAULT false,
  "confirmationTemplate" TEXT,
  "invitationTemplate" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DoctorBookingSettings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DoctorBookingSettings_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "DoctorBookingSettings_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DoctorBookingSettings_doctorId_key" ON "DoctorBookingSettings"("doctorId");
CREATE INDEX IF NOT EXISTS "DoctorBookingSettings_clinicId_idx" ON "DoctorBookingSettings"("clinicId");

ALTER TABLE "DoctorBookingSettings" ADD COLUMN "bufferMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DoctorBookingSettings" ADD CONSTRAINT "DoctorBookingSettings_bufferMinutes_check"
  CHECK ("bufferMinutes" BETWEEN 0 AND 120);

CREATE TYPE "ScheduleExceptionReason" AS ENUM ('VACACIONES', 'CONGRESO', 'PERSONAL', 'FESTIVO', 'OTRO');

CREATE TABLE "ScheduleException" (
  "id" TEXT NOT NULL,
  "doctorId" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "reason" "ScheduleExceptionReason" NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ScheduleException_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ScheduleException_range_check" CHECK ("startsAt" < "endsAt"),
  CONSTRAINT "ScheduleException_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ScheduleException_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ScheduleException_clinicId_doctorId_endsAt_idx" ON "ScheduleException"("clinicId", "doctorId", "endsAt");

COMMIT;
