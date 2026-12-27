ALTER TABLE "DoctorBookingSettings"
  ADD COLUMN "cancellationNoticeHours" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "DoctorBookingSettings_cancellationNoticeHours_check"
    CHECK ("cancellationNoticeHours" BETWEEN 0 AND 168);

CREATE TABLE "ClinicalHistory" (
  "id" TEXT PRIMARY KEY,
  "clinicId" TEXT NOT NULL REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "patientId" TEXT NOT NULL REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "updatedByUserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "version" INTEGER NOT NULL DEFAULT 1,
  "familyHistory" TEXT NOT NULL,
  "pathologicalHistory" TEXT NOT NULL,
  "nonPathologicalHistory" TEXT NOT NULL,
  "gynecologicHistory" TEXT,
  "presentIllness" TEXT NOT NULL,
  "reviewOfSystems" TEXT NOT NULL,
  "physicalExamination" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "ClinicalHistory_clinicId_patientId_key" ON "ClinicalHistory"("clinicId", "patientId");

CREATE TABLE "EncounterDiagnosis" (
  "encounterId" TEXT NOT NULL REFERENCES "ClinicalEncounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "code" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "isPrimary" BOOLEAN NOT NULL,
  PRIMARY KEY ("encounterId", "code")
);
CREATE UNIQUE INDEX "EncounterDiagnosis_one_primary_idx"
  ON "EncounterDiagnosis"("encounterId") WHERE "isPrimary";

CREATE TABLE "ConsentTemplate" (
  "id" TEXT PRIMARY KEY,
  "clinicId" TEXT NOT NULL REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "ConsentTemplate_clinicId_title_idx" ON "ConsentTemplate"("clinicId", "title");

CREATE TABLE "InformedConsent" (
  "id" TEXT PRIMARY KEY,
  "clinicId" TEXT NOT NULL REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "patientId" TEXT NOT NULL REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "doctorId" TEXT NOT NULL REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "encounterId" TEXT REFERENCES "ClinicalEncounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "templateId" TEXT NOT NULL REFERENCES "ConsentTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "clinicName" TEXT NOT NULL,
  "location" TEXT NOT NULL,
  "patientName" TEXT NOT NULL,
  "doctorName" TEXT NOT NULL,
  "procedure" TEXT NOT NULL,
  "issuedOn" TEXT NOT NULL,
  "signedAt" TIMESTAMP(3),
  "pdfFileId" TEXT REFERENCES "ClinicalFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InformedConsent_signed_pdf_check" CHECK (("signedAt" IS NULL) = ("pdfFileId" IS NULL))
);
CREATE UNIQUE INDEX "InformedConsent_pdfFileId_key" ON "InformedConsent"("pdfFileId");
CREATE INDEX "InformedConsent_clinicId_doctorId_patientId_createdAt_idx"
  ON "InformedConsent"("clinicId", "doctorId", "patientId", "createdAt");

CREATE TYPE "ConsentSigner" AS ENUM ('PATIENT', 'DOCTOR', 'WITNESS_ONE', 'WITNESS_TWO');
CREATE TABLE "ConsentSignature" (
  "consentId" TEXT NOT NULL REFERENCES "InformedConsent"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "signer" "ConsentSigner" NOT NULL,
  "name" TEXT NOT NULL,
  "fileId" TEXT NOT NULL REFERENCES "ClinicalFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  PRIMARY KEY ("consentId", "signer")
);
CREATE UNIQUE INDEX "ConsentSignature_fileId_key" ON "ConsentSignature"("fileId");

-- Signed records cannot be changed or deleted even outside the application.
CREATE FUNCTION "protect_signed_informed_consent"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."signedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'An informed consent must be created as a draft';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD."signedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'A signed informed consent is immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NEW."signedAt" IS NOT NULL AND (
    SELECT COUNT(*) FROM "ConsentSignature" WHERE "consentId" = NEW."id"
      AND "signer" IN ('PATIENT', 'DOCTOR')
  ) <> 2 THEN
    RAISE EXCEPTION 'A consent requires patient and doctor signatures';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "InformedConsent_protect_signed"
  BEFORE INSERT OR UPDATE OR DELETE ON "InformedConsent"
  FOR EACH ROW EXECUTE FUNCTION "protect_signed_informed_consent"();

CREATE FUNCTION "protect_signed_consent_signature"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  consent_id TEXT;
  signed_at TIMESTAMP(3);
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Consent signatures are append-only';
  END IF;
  IF TG_OP = 'DELETE' THEN
    consent_id := OLD."consentId";
  ELSE
    consent_id := NEW."consentId";
  END IF;
  SELECT "signedAt" INTO signed_at FROM "InformedConsent" WHERE "id" = consent_id FOR UPDATE;
  IF signed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Signatures of a signed informed consent are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "ConsentSignature_protect_signed"
  BEFORE INSERT OR UPDATE OR DELETE ON "ConsentSignature"
  FOR EACH ROW EXECUTE FUNCTION "protect_signed_consent_signature"();

CREATE TABLE "ClinicalNoteTemplate" (
  "id" TEXT PRIMARY KEY,
  "clinicId" TEXT NOT NULL REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "doctorId" TEXT NOT NULL REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "specialty" TEXT NOT NULL,
  "subjective" TEXT NOT NULL,
  "objective" TEXT NOT NULL,
  "assessment" TEXT NOT NULL,
  "plan" TEXT NOT NULL
);
CREATE INDEX "ClinicalNoteTemplate_clinicId_doctorId_name_idx" ON "ClinicalNoteTemplate"("clinicId", "doctorId", "name");

CREATE TABLE "ClinicalQuickPhrase" (
  "id" TEXT PRIMARY KEY,
  "clinicId" TEXT NOT NULL REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "doctorId" TEXT NOT NULL REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "label" TEXT NOT NULL,
  "text" TEXT NOT NULL
);
CREATE INDEX "ClinicalQuickPhrase_clinicId_doctorId_label_idx" ON "ClinicalQuickPhrase"("clinicId", "doctorId", "label");

CREATE TABLE "DoctorCalendarFeed" (
  "doctorId" TEXT PRIMARY KEY REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "tokenHash" TEXT NOT NULL,
  "rotatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "DoctorCalendarFeed_tokenHash_key" ON "DoctorCalendarFeed"("tokenHash");
