-- Demo schedules were seeded without a site. Clinics with two sites then
-- offer no booking slots, because a patient never chooses the destination.
-- Assign each demo schedule the "Sede Centro" of its own demo clinic.
UPDATE "Schedule" AS s
SET "locationId" = l."id"
FROM "ClinicLocation" AS l
JOIN "Clinic" AS c ON c."id" = l."clinicId"
WHERE s."locationId" IS NULL
  AND s."clinicId" = c."id"
  AND c."slug" LIKE 'dopilot-demo-v1-%'
  AND l."name" = 'Sede Centro (demostración)'
  AND l."isActive" = true;
