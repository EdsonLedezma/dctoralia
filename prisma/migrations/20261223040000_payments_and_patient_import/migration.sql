ALTER TABLE "Service" ADD COLUMN "priceCents" INTEGER;
UPDATE "Service" SET "priceCents" = ROUND("price"::numeric * 100)::integer;
ALTER TABLE "Service" ALTER COLUMN "priceCents" SET NOT NULL;

-- Keep legacy price-only writes working during a rolling deployment.
CREATE FUNCTION "sync_legacy_service_price_cents"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."priceCents" IS NULL THEN
    NEW."priceCents" := ROUND(NEW."price"::numeric * 100)::integer;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW."price" IS DISTINCT FROM OLD."price"
      AND NEW."priceCents" IS NOT DISTINCT FROM OLD."priceCents" THEN
      NEW."priceCents" := ROUND(NEW."price"::numeric * 100)::integer;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Service_sync_legacy_price_cents"
BEFORE INSERT OR UPDATE OF "price" ON "Service"
FOR EACH ROW EXECUTE FUNCTION "sync_legacy_service_price_cents"();

ALTER TABLE "ClinicPatient" ADD COLUMN "importNotes" TEXT;

CREATE TYPE "AppointmentPaymentCurrency" AS ENUM ('MXN');
CREATE TYPE "AppointmentPaymentMethod" AS ENUM ('EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'OTRO');

CREATE UNIQUE INDEX "Appointment_id_clinicId_key" ON "Appointment"("id", "clinicId");

CREATE TABLE "AppointmentPayment" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "appointmentId" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "currency" "AppointmentPaymentCurrency" NOT NULL DEFAULT 'MXN',
  "method" "AppointmentPaymentMethod" NOT NULL,
  "reference" TEXT,
  "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "recordedByUserId" TEXT NOT NULL,
  "voidedAt" TIMESTAMP(3),
  "voidReason" TEXT,
  "voidedByUserId" TEXT,
  CONSTRAINT "AppointmentPayment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AppointmentPayment_positive_amount" CHECK ("amountCents" > 0),
  CONSTRAINT "AppointmentPayment_void_fields" CHECK (
    ("voidedAt" IS NULL AND "voidReason" IS NULL AND "voidedByUserId" IS NULL)
    OR ("voidedAt" IS NOT NULL AND "voidReason" IS NOT NULL AND "voidedByUserId" IS NOT NULL)
  ),
  CONSTRAINT "AppointmentPayment_clinicId_fkey"
    FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "AppointmentPayment_appointmentId_clinicId_fkey"
    FOREIGN KEY ("appointmentId", "clinicId") REFERENCES "Appointment"("id", "clinicId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "AppointmentPayment_recordedByUserId_fkey"
    FOREIGN KEY ("recordedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "AppointmentPayment_voidedByUserId_fkey"
    FOREIGN KEY ("voidedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AppointmentPayment_clinicId_paidAt_idx" ON "AppointmentPayment"("clinicId", "paidAt");
CREATE INDEX "AppointmentPayment_appointmentId_clinicId_voidedAt_idx"
  ON "AppointmentPayment"("appointmentId", "clinicId", "voidedAt");
