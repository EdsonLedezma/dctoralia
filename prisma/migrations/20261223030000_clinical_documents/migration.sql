CREATE TYPE "ClinicalOrderType" AS ENUM ('LABORATORIO', 'IMAGEN', 'REFERENCIA');

CREATE TABLE "DoctorProfessionalProfile" (
    "doctorId" TEXT NOT NULL,
    "degreeInstitution" TEXT,
    "specialtyLicense" TEXT,
    "specialtyInstitution" TEXT,
    "signaturePathname" TEXT,
    "logoPathname" TEXT,
    CONSTRAINT "DoctorProfessionalProfile_pkey" PRIMARY KEY ("doctorId"),
    CONSTRAINT "DoctorProfessionalProfile_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ClinicalOrder" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "encounterId" TEXT NOT NULL,
    "type" "ClinicalOrderType" NOT NULL,
    "studies" TEXT[],
    "destinationSpecialty" TEXT,
    "presumptiveDiagnosis" TEXT NOT NULL,
    "instructions" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClinicalOrder_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ClinicalOrder_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ClinicalOrder_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ClinicalOrder_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ClinicalOrder_encounterId_fkey" FOREIGN KEY ("encounterId") REFERENCES "ClinicalEncounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ClinicalOrder_encounterId_issuedAt_idx" ON "ClinicalOrder"("encounterId", "issuedAt" DESC);
