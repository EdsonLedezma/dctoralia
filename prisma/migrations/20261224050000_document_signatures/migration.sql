ALTER TABLE "DoctorProfessionalProfile" ADD COLUMN "signatureRfc" TEXT;

CREATE TYPE "DocumentSignatureType" AS ENUM ('RECETA', 'NOTA', 'ORDEN');
CREATE TYPE "DocumentSignatureVerification" AS ENUM ('VERIFIED', 'CHAIN_UNVERIFIED');

CREATE TABLE "DocumentSignature" (
    "id" UUID NOT NULL,
    "clinicId" TEXT NOT NULL,
    "type" "DocumentSignatureType" NOT NULL,
    "documentId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "algorithm" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "certificate" TEXT NOT NULL,
    "serialNumber" TEXT NOT NULL,
    "rfc" TEXT NOT NULL,
    "signerName" TEXT NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL,
    "verification" "DocumentSignatureVerification" NOT NULL,
    CONSTRAINT "DocumentSignature_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DocumentSignature_clinicId_fkey" FOREIGN KEY ("clinicId")
      REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "DocumentSignature_clinicId_type_documentId_key"
    ON "DocumentSignature"("clinicId", "type", "documentId");

CREATE FUNCTION reject_document_signature_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Document signatures are immutable';
END;
$$;

CREATE TRIGGER document_signature_immutable
BEFORE UPDATE OR DELETE ON "DocumentSignature"
FOR EACH ROW EXECUTE FUNCTION reject_document_signature_mutation();
