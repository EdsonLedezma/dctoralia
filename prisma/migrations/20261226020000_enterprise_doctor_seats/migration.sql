ALTER TABLE "ClinicSubscription"
ADD COLUMN "doctorSeatCount" INTEGER NOT NULL DEFAULT 1;

UPDATE "ClinicSubscription"
SET "doctorSeatCount" = 3
WHERE "plan" = 'ENTERPRISE';
