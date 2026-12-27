-- Reconcile objects that earlier releases created with `prisma db push` and
-- never captured in a migration (patient portal, prescriptions, voice agent,
-- agenda administrators and several columns). A clean database built only with
-- `migrate deploy` was missing them.
--
-- Every statement is idempotent so this migration is safe on databases that
-- already have these objects from `db push`: tables, columns and indexes use
-- IF NOT EXISTS, and types and foreign keys ignore duplicate_object.

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "VoiceAgentLineStatus" AS ENUM ('PENDING', 'ACTIVE', 'DISABLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AlterEnum
ALTER TYPE "PatientMessagePurpose" ADD VALUE IF NOT EXISTS 'APPOINTMENT_CONFIRMATION';

ALTER TYPE "PatientMessagePurpose" ADD VALUE IF NOT EXISTS 'PORTAL_INVITATION';

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "intakeAllergies" TEXT,
ADD COLUMN IF NOT EXISTS "intakeContext" TEXT,
ADD COLUMN IF NOT EXISTS "intakeMedications" TEXT,
ADD COLUMN IF NOT EXISTS "intakeSymptoms" TEXT;

-- AlterTable
ALTER TABLE "ClinicSubscription" ADD COLUMN IF NOT EXISTS "voiceAgentEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ClinicalEncounter" ADD COLUMN IF NOT EXISTS "patientSummary" TEXT;

-- AlterTable
ALTER TABLE "ClinicalFile" ADD COLUMN IF NOT EXISTS "uploadReservationId" TEXT;

-- AlterTable
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "address" TEXT,
ADD COLUMN IF NOT EXISTS "city" TEXT,
ADD COLUMN IF NOT EXISTS "googleMapsUrl" TEXT,
ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "state" TEXT;

-- AlterTable
ALTER TABLE "Notification" ALTER COLUMN "recipientUserId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isGuest" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "username" TEXT,
ALTER COLUMN "email" DROP NOT NULL,
ALTER COLUMN "password" DROP NOT NULL;

-- CreateTable
CREATE TABLE IF NOT EXISTS "VoiceAgentLine" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "mutationsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "vapiPhoneNumberId" TEXT,
    "vapiDialInNumber" TEXT,
    "vapiAssistantId" TEXT,
    "phoneNumber" TEXT NOT NULL,
    "status" "VoiceAgentLineStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VoiceAgentLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "VoicePatientCode" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VoicePatientCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "VoiceCallSession" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "patientId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VoiceCallSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "VoiceToolOperation" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VoiceToolOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ClinicalPrescription" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "encounterId" TEXT NOT NULL,
    "issuedByUserId" TEXT NOT NULL,
    "instructions" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedByUserId" TEXT,

    CONSTRAINT "ClinicalPrescription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ClinicalPrescriptionMedication" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dose" TEXT NOT NULL,
    "route" TEXT,
    "frequency" TEXT NOT NULL,
    "duration" TEXT,
    "notes" TEXT,

    CONSTRAINT "ClinicalPrescriptionMedication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PatientPortalAccess" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PatientPortalAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PatientPortalInvitation" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "encounterId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "claimAttempts" INTEGER NOT NULL DEFAULT 0,
    "recipientPhone" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PatientPortalInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PatientUploadGrant" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "encounterId" TEXT NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,
    "capacity" INTEGER NOT NULL DEFAULT 2,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PatientUploadGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PatientUploadReservation" (
    "id" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pathname" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RESERVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PatientUploadReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AgendaAdministrator" (
    "id" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgendaAdministrator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PatientAccountLink" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PatientAccountLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "VoiceAgentLine_vapiPhoneNumberId_key" ON "VoiceAgentLine"("vapiPhoneNumberId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "VoiceAgentLine_phoneNumber_key" ON "VoiceAgentLine"("phoneNumber");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VoiceAgentLine_doctorId_status_idx" ON "VoiceAgentLine"("doctorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "VoiceAgentLine_clinicId_doctorId_key" ON "VoiceAgentLine"("clinicId", "doctorId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "VoicePatientCode_tokenHash_key" ON "VoicePatientCode"("tokenHash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VoicePatientCode_lineId_patientId_createdAt_idx" ON "VoicePatientCode"("lineId", "patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "VoiceCallSession_callId_key" ON "VoiceCallSession"("callId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VoiceCallSession_lineId_createdAt_idx" ON "VoiceCallSession"("lineId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "VoiceToolOperation_sessionId_requestKey_key" ON "VoiceToolOperation"("sessionId", "requestKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ClinicalPrescription_patientId_issuedAt_idx" ON "ClinicalPrescription"("patientId", "issuedAt" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ClinicalPrescription_clinicId_doctorId_issuedAt_idx" ON "ClinicalPrescription"("clinicId", "doctorId", "issuedAt" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ClinicalPrescription_encounterId_issuedAt_idx" ON "ClinicalPrescription"("encounterId", "issuedAt" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ClinicalPrescriptionMedication_prescriptionId_idx" ON "ClinicalPrescriptionMedication"("prescriptionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PatientPortalAccess_clinicId_active_idx" ON "PatientPortalAccess"("clinicId", "active");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PatientPortalAccess_patientId_doctorId_key" ON "PatientPortalAccess"("patientId", "doctorId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PatientPortalInvitation_encounterId_key" ON "PatientPortalInvitation"("encounterId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PatientPortalInvitation_tokenHash_key" ON "PatientPortalInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PatientPortalInvitation_patientId_expiresAt_idx" ON "PatientPortalInvitation"("patientId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PatientUploadGrant_encounterId_key" ON "PatientUploadGrant"("encounterId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PatientUploadGrant_patientId_doctorId_createdAt_idx" ON "PatientUploadGrant"("patientId", "doctorId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PatientUploadReservation_pathname_key" ON "PatientUploadReservation"("pathname");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PatientUploadReservation_grantId_status_idx" ON "PatientUploadReservation"("grantId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AgendaAdministrator_userId_active_idx" ON "AgendaAdministrator"("userId", "active");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AgendaAdministrator_doctorId_userId_key" ON "AgendaAdministrator"("doctorId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PatientAccountLink_patientId_key" ON "PatientAccountLink"("patientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PatientAccountLink_userId_active_idx" ON "PatientAccountLink"("userId", "active");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ClinicalFile_uploadReservationId_key" ON "ClinicalFile"("uploadReservationId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "VoiceAgentLine" ADD CONSTRAINT "VoiceAgentLine_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "VoiceAgentLine" ADD CONSTRAINT "VoiceAgentLine_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "VoicePatientCode" ADD CONSTRAINT "VoicePatientCode_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "VoiceAgentLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "VoicePatientCode" ADD CONSTRAINT "VoicePatientCode_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "VoiceCallSession" ADD CONSTRAINT "VoiceCallSession_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "VoiceAgentLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "VoiceCallSession" ADD CONSTRAINT "VoiceCallSession_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "VoiceToolOperation" ADD CONSTRAINT "VoiceToolOperation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "VoiceCallSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ClinicalPrescription" ADD CONSTRAINT "ClinicalPrescription_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ClinicalPrescription" ADD CONSTRAINT "ClinicalPrescription_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ClinicalPrescription" ADD CONSTRAINT "ClinicalPrescription_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ClinicalPrescription" ADD CONSTRAINT "ClinicalPrescription_encounterId_fkey" FOREIGN KEY ("encounterId") REFERENCES "ClinicalEncounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ClinicalPrescription" ADD CONSTRAINT "ClinicalPrescription_issuedByUserId_fkey" FOREIGN KEY ("issuedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ClinicalPrescription" ADD CONSTRAINT "ClinicalPrescription_voidedByUserId_fkey" FOREIGN KEY ("voidedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ClinicalPrescriptionMedication" ADD CONSTRAINT "ClinicalPrescriptionMedication_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "ClinicalPrescription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ClinicalFile" ADD CONSTRAINT "ClinicalFile_uploadReservationId_fkey" FOREIGN KEY ("uploadReservationId") REFERENCES "PatientUploadReservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientPortalAccess" ADD CONSTRAINT "PatientPortalAccess_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientPortalAccess" ADD CONSTRAINT "PatientPortalAccess_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientPortalAccess" ADD CONSTRAINT "PatientPortalAccess_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientPortalInvitation" ADD CONSTRAINT "PatientPortalInvitation_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientPortalInvitation" ADD CONSTRAINT "PatientPortalInvitation_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientPortalInvitation" ADD CONSTRAINT "PatientPortalInvitation_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientUploadGrant" ADD CONSTRAINT "PatientUploadGrant_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientUploadGrant" ADD CONSTRAINT "PatientUploadGrant_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientUploadGrant" ADD CONSTRAINT "PatientUploadGrant_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientUploadGrant" ADD CONSTRAINT "PatientUploadGrant_encounterId_fkey" FOREIGN KEY ("encounterId") REFERENCES "ClinicalEncounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientUploadReservation" ADD CONSTRAINT "PatientUploadReservation_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "PatientUploadGrant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientUploadReservation" ADD CONSTRAINT "PatientUploadReservation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AgendaAdministrator" ADD CONSTRAINT "AgendaAdministrator_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AgendaAdministrator" ADD CONSTRAINT "AgendaAdministrator_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AgendaAdministrator" ADD CONSTRAINT "AgendaAdministrator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientAccountLink" ADD CONSTRAINT "PatientAccountLink_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PatientAccountLink" ADD CONSTRAINT "PatientAccountLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
