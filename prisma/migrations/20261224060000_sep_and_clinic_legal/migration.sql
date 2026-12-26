CREATE TYPE "ArcoRight" AS ENUM ('ACCESS', 'RECTIFICATION', 'CANCELLATION', 'OPPOSITION', 'REVOCATION');
CREATE TYPE "ArcoStatus" AS ENUM ('RECEIVED', 'IN_REVIEW', 'APPROVED', 'DENIED', 'FULFILLED');

CREATE TABLE "DoctorSepLookup" (
  "doctorId" TEXT NOT NULL,
  "license" TEXT NOT NULL,
  "result" TEXT NOT NULL,
  "profession" TEXT,
  "source" TEXT NOT NULL,
  "checkedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DoctorSepLookup_pkey" PRIMARY KEY ("doctorId"),
  CONSTRAINT "DoctorSepLookup_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ClinicPrivacyNotice" (
  "clinicId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "sections" JSONB NOT NULL,
  "publishedBy" TEXT NOT NULL,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClinicPrivacyNotice_pkey" PRIMARY KEY ("clinicId", "version"),
  CONSTRAINT "ClinicPrivacyNotice_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ClinicProcessorAcceptance" (
  "clinicId" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "document" TEXT NOT NULL,
  "acceptedBy" TEXT NOT NULL,
  "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ip" TEXT NOT NULL,
  CONSTRAINT "ClinicProcessorAcceptance_pkey" PRIMARY KEY ("clinicId", "version"),
  CONSTRAINT "ClinicProcessorAcceptance_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ClinicArcoChallenge" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "contact" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ClinicArcoChallenge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClinicArcoChallenge_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ClinicArcoChallenge_expiresAt_idx" ON "ClinicArcoChallenge"("expiresAt");

CREATE TABLE "ClinicArcoRequest" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "patientId" TEXT,
  "requestedBy" TEXT,
  "contact" TEXT,
  "requester" TEXT NOT NULL,
  "right" "ArcoRight" NOT NULL,
  "details" TEXT NOT NULL,
  "status" "ArcoStatus" NOT NULL DEFAULT 'RECEIVED',
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "responseDueAt" TIMESTAMP(3) NOT NULL,
  "respondedAt" TIMESTAMP(3),
  "fulfillDueAt" TIMESTAMP(3),
  "fulfilledAt" TIMESTAMP(3),
  "response" TEXT,
  "exportPdf" BYTEA,
  CONSTRAINT "ClinicArcoRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClinicArcoRequest_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ClinicArcoRequest_clinicId_status_responseDueAt_idx" ON "ClinicArcoRequest"("clinicId", "status", "responseDueAt");
CREATE INDEX "ClinicArcoRequest_requestedBy_receivedAt_idx" ON "ClinicArcoRequest"("requestedBy", "receivedAt");

CREATE TABLE "LegalRateLimit" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 1,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LegalRateLimit_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "LegalRateLimit_expiresAt_idx" ON "LegalRateLimit"("expiresAt");

