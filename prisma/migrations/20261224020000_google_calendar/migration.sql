CREATE TABLE "GoogleCalendarConnection" (
    "doctorId" TEXT PRIMARY KEY REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "clinicId" TEXT NOT NULL,
    "googleSubject" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "destinationId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "reauthAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "nextSyncAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "syncFailures" INTEGER NOT NULL DEFAULT 0,
    "leaseId" TEXT,
    "leaseUntil" TIMESTAMP(3)
);

CREATE TABLE "GoogleCalendarSource" (
    "doctorId" TEXT NOT NULL REFERENCES "GoogleCalendarConnection"("doctorId") ON DELETE CASCADE ON UPDATE CASCADE,
    "calendarId" TEXT NOT NULL,
    "syncToken" TEXT,
    "refreshedAt" TIMESTAMP(3),
    PRIMARY KEY ("doctorId", "calendarId")
);

CREATE TABLE "GoogleCalendarBusyBlock" (
    "doctorId" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    PRIMARY KEY ("doctorId", "calendarId", "eventId"),
    FOREIGN KEY ("doctorId", "calendarId") REFERENCES "GoogleCalendarSource"("doctorId", "calendarId") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "GoogleCalendarJob" (
    "doctorId" TEXT NOT NULL REFERENCES "GoogleCalendarConnection"("doctorId") ON DELETE CASCADE ON UPDATE CASCADE,
    "appointmentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("doctorId", "appointmentId")
);

CREATE TABLE "GoogleCalendarEventLink" (
    "doctorId" TEXT NOT NULL REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "clinicId" TEXT NOT NULL,
    "googleSubject" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "googleEventId" TEXT NOT NULL,
    PRIMARY KEY ("doctorId", "clinicId", "googleSubject", "appointmentId")
);

CREATE INDEX "GoogleCalendarConnection_nextSyncAt_idx" ON "GoogleCalendarConnection"("nextSyncAt");
CREATE INDEX "GoogleCalendarBusyBlock_doctorId_startsAt_endsAt_idx" ON "GoogleCalendarBusyBlock"("doctorId", "startsAt", "endsAt");
CREATE INDEX "GoogleCalendarJob_doctorId_runAt_idx" ON "GoogleCalendarJob"("doctorId", "runAt");

-- Capture changes from every writer in the same transaction as the appointment.
-- There is no outbound call, patient detail, or foreign key to the appointment.
CREATE FUNCTION "queue_google_calendar_appointment"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND (
        OLD."doctorId", OLD."clinicId", OLD."date", OLD."time", OLD."duration",
        OLD."status", OLD."patientId", OLD."locationId", OLD."locationName", OLD."locationAddress"
    ) IS NOT DISTINCT FROM (
        NEW."doctorId", NEW."clinicId", NEW."date", NEW."time", NEW."duration",
        NEW."status", NEW."patientId", NEW."locationId", NEW."locationName", NEW."locationAddress"
    ) THEN
        RETURN NULL;
    END IF;

    IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD."doctorId" <> NEW."doctorId") THEN
        INSERT INTO "GoogleCalendarJob" ("doctorId", "appointmentId")
        SELECT "doctorId", OLD."id" FROM "GoogleCalendarConnection"
        WHERE "doctorId" = OLD."doctorId"
        ON CONFLICT ("doctorId", "appointmentId") DO UPDATE SET
            "revision" = "GoogleCalendarJob"."revision" + 1, "attempts" = 0, "runAt" = CURRENT_TIMESTAMP;
    END IF;

    IF TG_OP <> 'DELETE' THEN
        INSERT INTO "GoogleCalendarJob" ("doctorId", "appointmentId")
        SELECT "doctorId", NEW."id" FROM "GoogleCalendarConnection"
        WHERE "doctorId" = NEW."doctorId"
          AND (NEW."clinicId" IS NULL OR NEW."clinicId" = "clinicId" OR TG_OP = 'UPDATE')
        ON CONFLICT ("doctorId", "appointmentId") DO UPDATE SET
            "revision" = "GoogleCalendarJob"."revision" + 1, "attempts" = 0, "runAt" = CURRENT_TIMESTAMP;
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER "appointment_google_calendar_outbox"
AFTER INSERT OR UPDATE OR DELETE ON "Appointment"
FOR EACH ROW EXECUTE FUNCTION "queue_google_calendar_appointment"();
