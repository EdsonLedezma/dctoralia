BEGIN;

CREATE TYPE "LicenseVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

ALTER TABLE "Doctor"
  ADD COLUMN "licenseVerificationStatus" "LicenseVerificationStatus" NOT NULL DEFAULT 'VERIFIED',
  ADD COLUMN "licenseReviewedAt" TIMESTAMP(3),
  ADD COLUMN "licenseReviewedById" TEXT,
  ADD COLUMN "licenseReviewNote" TEXT,
  ADD CONSTRAINT "Doctor_licenseReviewedById_fkey"
    FOREIGN KEY ("licenseReviewedById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- Existing profiles remain visible. Their review fields stay empty because no review took place.
ALTER TABLE "Doctor" ALTER COLUMN "licenseVerificationStatus" SET DEFAULT 'PENDING';

CREATE INDEX "Doctor_license_review_queue_idx"
  ON "Doctor"("licenseVerificationStatus", "createdAt", "id");

-- Approval applies to the stored license. Any change requires a fresh review.
CREATE FUNCTION reset_doctor_license_review() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."license" IS DISTINCT FROM OLD."license" THEN
    NEW."licenseVerificationStatus" := 'PENDING';
    NEW."licenseReviewedAt" := NULL;
    NEW."licenseReviewedById" := NULL;
    NEW."licenseReviewNote" := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER doctor_license_change_requires_review
  BEFORE UPDATE OF "license" ON "Doctor"
  FOR EACH ROW EXECUTE FUNCTION reset_doctor_license_review();

COMMIT;
