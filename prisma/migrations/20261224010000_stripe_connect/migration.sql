CREATE TYPE "DepositMode" AS ENUM ('DISABLED', 'FIXED', 'PERCENTAGE');
CREATE TYPE "AppointmentPaymentSource" AS ENUM ('MANUAL', 'ONLINE');

CREATE TABLE "ClinicPaymentAccount" (
    "clinicId" TEXT NOT NULL,
    "stripeAccountId" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'MX',
    "detailsSubmitted" BOOLEAN NOT NULL DEFAULT false,
    "chargesEnabled" BOOLEAN NOT NULL DEFAULT false,
    "payoutsEnabled" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "ClinicPaymentAccount_pkey" PRIMARY KEY ("clinicId"),
    CONSTRAINT "ClinicPaymentAccount_clinicId_fkey"
        FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ClinicPaymentAccount_stripeAccountId_key" ON "ClinicPaymentAccount"("stripeAccountId");

CREATE TABLE "ConnectWebhookEvent" (
    "id" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConnectWebhookEvent_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Service"
    ADD COLUMN "depositMode" "DepositMode" NOT NULL DEFAULT 'DISABLED',
    ADD COLUMN "depositValue" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "depositRequired" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Appointment"
    ADD COLUMN "paymentHoldUntil" TIMESTAMP(3),
    ADD COLUMN "depositAmountCents" INTEGER,
    ADD COLUMN "depositStripeAccountId" TEXT,
    ADD COLUMN "depositStatusToken" UUID,
    ADD COLUMN "refundPending" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "Appointment_depositStatusToken_key" ON "Appointment"("depositStatusToken");
CREATE INDEX "Appointment_refundPending_idx" ON "Appointment"("refundPending");

ALTER TABLE "AppointmentPayment"
    ALTER COLUMN "recordedByUserId" DROP NOT NULL,
    ADD COLUMN "source" "AppointmentPaymentSource" NOT NULL DEFAULT 'MANUAL',
    ADD COLUMN "externalPaymentId" TEXT,
    ADD COLUMN "refundedCents" INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX "AppointmentPayment_externalPaymentId_key" ON "AppointmentPayment"("externalPaymentId");
