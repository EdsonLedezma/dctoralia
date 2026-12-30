-- Vínculo doctor–paciente, invitación sin consulta, prueba gratuita y recuperación de contraseña.
ALTER TABLE "Patient" ADD COLUMN "contactEmail" TEXT;
ALTER TABLE "ClinicSubscription" ADD COLUMN "trialEndsAt" TIMESTAMP(3),
  ADD COLUMN "freeTrialEndsAt" TIMESTAMP(3);
ALTER TABLE "PatientPortalInvitation" ALTER COLUMN "encounterId" DROP NOT NULL;

CREATE TABLE "DoctorPatientHistory" (
  "id" TEXT NOT NULL,
  "doctorId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "bloodType" "BloodType",
  "allergies" TEXT[],
  "medications" TEXT[],
  "chronicDiseases" TEXT[],
  "surgeries" TEXT[],
  "immunizations" TEXT[],
  "notes" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DoctorPatientHistory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DoctorPatientHistory_doctorId_patientId_clinicId_key" ON "DoctorPatientHistory"("doctorId", "patientId", "clinicId");
CREATE INDEX "DoctorPatientHistory_patientId_idx" ON "DoctorPatientHistory"("patientId");
ALTER TABLE "DoctorPatientHistory" ADD CONSTRAINT "DoctorPatientHistory_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DoctorPatientHistory" ADD CONSTRAINT "DoctorPatientHistory_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DoctorPatientHistory" ADD CONSTRAINT "DoctorPatientHistory_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DoctorPatientHistory" ADD CONSTRAINT "DoctorPatientHistory_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "DoctorPatient" (
  "id" TEXT NOT NULL,
  "doctorId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "addedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DoctorPatient_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DoctorPatient_doctorId_patientId_clinicId_key" ON "DoctorPatient"("doctorId", "patientId", "clinicId");
CREATE INDEX "DoctorPatient_patientId_idx" ON "DoctorPatient"("patientId");
CREATE INDEX "DoctorPatient_clinicId_doctorId_idx" ON "DoctorPatient"("clinicId", "doctorId");
ALTER TABLE "DoctorPatient" ADD CONSTRAINT "DoctorPatient_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DoctorPatient" ADD CONSTRAINT "DoctorPatient_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DoctorPatient" ADD CONSTRAINT "DoctorPatient_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DoctorPatient" ADD CONSTRAINT "DoctorPatient_addedByUserId_fkey" FOREIGN KEY ("addedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "PasswordResetToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");
CREATE INDEX "PasswordResetToken_userId_expiresAt_idx" ON "PasswordResetToken"("userId", "expiresAt");
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Los servicios presenciales se guardaban sin consultorio y no aparecían al agendar.
UPDATE "Service" s SET "clinicId" = d."clinicId"
FROM "Doctor" d WHERE d."id" = s."doctorId" AND s."clinicId" IS NULL AND d."clinicId" IS NOT NULL;

-- Pacientes que un doctor ya dio de alta, importó o atendió.
INSERT INTO "DoctorPatient" ("id", "doctorId", "patientId", "clinicId", "addedByUserId")
SELECT gen_random_uuid()::text, r."doctorId", r."patientId", r."clinicId", r."addedByUserId"
FROM (
  SELECT DISTINCT ON (x."doctorId", x."patientId", x."clinicId") x.*
  FROM (
    SELECT d."id" AS "doctorId", cp."patientId", cp."clinicId", cp."addedByUserId"
    FROM "ClinicPatient" cp JOIN "Doctor" d ON d."userId" = cp."addedByUserId"
    WHERE cp."status" = 'ACTIVE'
    UNION ALL
    SELECT a."doctorId", a."patientId", a."clinicId", NULL
    FROM "Appointment" a WHERE a."clinicId" IS NOT NULL AND a."status" = 'COMPLETED'
    UNION ALL
    SELECT e."doctorId", e."patientId", e."clinicId", NULL
    FROM "ClinicalEncounter" e WHERE e."status" = 'SIGNED'
  ) x
  ORDER BY x."doctorId", x."patientId", x."clinicId", x."addedByUserId" NULLS LAST
) r
ON CONFLICT DO NOTHING;

UPDATE "Patient" p SET "contactEmail" = u."email"
FROM "User" u WHERE u."id" = p."userId" AND u."email" IS NOT NULL;

-- Consultorios que nunca contrataron: 15 días de prueba a partir de esta versión.
UPDATE "ClinicSubscription"
SET "status" = 'TRIALING', "trialEndsAt" = CURRENT_TIMESTAMP + INTERVAL '15 days',
    "freeTrialEndsAt" = CURRENT_TIMESTAMP + INTERVAL '15 days'
WHERE "status" = 'PAUSED' AND "providerSubscriptionId" IS NULL;
