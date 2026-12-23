CREATE TYPE "ServiceModality" AS ENUM ('PRESENCIAL', 'VIDEO');

ALTER TABLE "Service" ADD COLUMN "modality" "ServiceModality" NOT NULL DEFAULT 'PRESENCIAL';
ALTER TABLE "Appointment"
    ADD COLUMN "modality" "ServiceModality" NOT NULL DEFAULT 'PRESENCIAL',
    ADD COLUMN "videoOpenedRoom" TEXT;

CREATE TABLE "TeleconsultationConsent" (
    "appointmentId" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorUserId" TEXT,
    "source" TEXT NOT NULL,
    CONSTRAINT "TeleconsultationConsent_pkey" PRIMARY KEY ("appointmentId", "version"),
    CONSTRAINT "TeleconsultationConsent_appointmentId_clinicId_fkey" FOREIGN KEY ("appointmentId", "clinicId")
        REFERENCES "Appointment"("id", "clinicId") ON DELETE RESTRICT ON UPDATE RESTRICT
);
