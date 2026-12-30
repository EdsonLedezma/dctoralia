-- Datos de 20261229000000_patient_flow para una base actualizada con `db push`.
-- Se puede repetir sin duplicar ni reiniciar pruebas gratuitas.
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
FROM "User" u WHERE u."id" = p."userId" AND u."email" IS NOT NULL AND p."contactEmail" IS NULL;

-- Consultorios que nunca contrataron: 15 días de prueba a partir de esta versión.
UPDATE "ClinicSubscription"
SET "status" = 'TRIALING', "trialEndsAt" = CURRENT_TIMESTAMP + INTERVAL '15 days',
    "freeTrialEndsAt" = CURRENT_TIMESTAMP + INTERVAL '15 days'
WHERE "status" = 'PAUSED' AND "providerSubscriptionId" IS NULL AND "freeTrialEndsAt" IS NULL;
