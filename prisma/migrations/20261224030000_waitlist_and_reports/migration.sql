ALTER TYPE "PatientMessagePurpose" ADD VALUE 'WAITLIST_OFFER';
ALTER TYPE "NotificationType" ADD VALUE 'WAITLIST_OFFER';

CREATE TYPE "WaitlistStatus" AS ENUM ('ACTIVE', 'OFFERED', 'BOOKED', 'EXPIRED', 'CANCELLED');
CREATE TYPE "WaitlistChannel" AS ENUM ('APP', 'SMS', 'WHATSAPP');
CREATE TYPE "WaitlistOfferStatus" AS ENUM ('PENDING', 'BOOKED', 'EXPIRED', 'UNAVAILABLE');

CREATE TABLE "WaitlistEntry" (
    "id" TEXT PRIMARY KEY,
    "clinicId" TEXT NOT NULL REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "doctorId" TEXT NOT NULL REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "patientId" TEXT NOT NULL REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "serviceId" TEXT REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "validUntil" TIMESTAMP(3) NOT NULL,
    "windows" JSONB NOT NULL,
    "channel" "WaitlistChannel" NOT NULL DEFAULT 'APP',
    "status" "WaitlistStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "WaitlistRelease" (
    "id" TEXT PRIMARY KEY,
    "clinicId" TEXT NOT NULL REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "doctorId" TEXT NOT NULL REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "readyAt" TIMESTAMP(3)
);

CREATE TABLE "WaitlistOffer" (
    "id" TEXT PRIMARY KEY,
    "releaseId" TEXT NOT NULL REFERENCES "WaitlistRelease"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "entryId" TEXT NOT NULL REFERENCES "WaitlistEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "serviceId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "time" TEXT NOT NULL,
    "duration" INTEGER NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "WaitlistOfferStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "appointmentId" TEXT REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "WaitlistEntry_clinicId_doctorId_status_createdAt_id_idx" ON "WaitlistEntry"("clinicId", "doctorId", "status", "createdAt", "id");
CREATE INDEX "WaitlistEntry_patientId_status_idx" ON "WaitlistEntry"("patientId", "status");
CREATE INDEX "WaitlistEntry_status_validUntil_idx" ON "WaitlistEntry"("status", "validUntil");
CREATE INDEX "WaitlistRelease_readyAt_id_idx" ON "WaitlistRelease"("readyAt", "id");
CREATE UNIQUE INDEX "WaitlistOffer_tokenHash_key" ON "WaitlistOffer"("tokenHash");
CREATE UNIQUE INDEX "WaitlistOffer_appointmentId_key" ON "WaitlistOffer"("appointmentId");
CREATE UNIQUE INDEX "WaitlistOffer_releaseId_entryId_key" ON "WaitlistOffer"("releaseId", "entryId");
CREATE INDEX "WaitlistOffer_entryId_status_idx" ON "WaitlistOffer"("entryId", "status");
CREATE INDEX "WaitlistOffer_createdAt_idx" ON "WaitlistOffer"("createdAt");
CREATE INDEX "Appointment_clinicId_patientId_status_date_idx" ON "Appointment"("clinicId", "patientId", "status", "date");
