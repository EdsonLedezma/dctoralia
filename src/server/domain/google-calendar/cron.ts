import type { GoogleCalendarConnection, PrismaClient } from "@prisma/client";
import {
  calendarAccessToken,
  CalendarLeaseBusy,
  withCalendarLease,
} from "./connection";
import type { CalendarConfig } from "./config";
import { googleClient, GoogleCalendarError } from "./google-client";
import { syncBusyCalendar } from "./pull";
import { pushAppointment } from "./push";

function backoff(attempts: number) {
  return Math.min(6 * 60, 5 * 2 ** Math.min(attempts, 8)) * 60_000;
}

async function syncConnection(
  db: PrismaClient,
  config: CalendarConfig,
  connection: GoogleCalendarConnection,
  signal: AbortSignal,
) {
  const { doctorId, syncFailures } = connection;
  const google = googleClient(config, fetch, signal);
  const now = new Date();
  const where = { doctorId, leaseId: connection.leaseId };
  let failed = false;
  try {
    const accessToken = await calendarAccessToken(
      db,
      config,
      google,
      connection,
    );
    const sources = await db.googleCalendarSource.findMany({
      where: { doctorId },
      orderBy: { calendarId: "asc" },
    });
    const pulls = await Promise.allSettled(
      sources.map((source) =>
        syncBusyCalendar(db, google, accessToken, source, now),
      ),
    );
    for (const result of pulls) {
      if (result.status === "fulfilled") continue;
      if (
        result.reason instanceof GoogleCalendarError &&
        result.reason.reauthorize
      )
        throw result.reason;
      failed = true;
    }

    const jobs = await db.googleCalendarJob.findMany({
      where: { doctorId, runAt: { lte: now } },
      orderBy: [{ runAt: "asc" }, { appointmentId: "asc" }],
      take: 12,
    });
    for (const job of jobs) {
      if (signal.aborted) {
        failed = true;
        break;
      }
      try {
        await pushAppointment(
          db,
          google,
          accessToken,
          connection,
          job,
          config.origin,
        );
      } catch (error) {
        if (error instanceof GoogleCalendarError && error.reauthorize)
          throw error;
        failed = true;
        const { appointmentId, revision, attempts } = job;
        await db.googleCalendarJob.updateMany({
          where: { doctorId, appointmentId, revision },
          data: {
            attempts: { increment: 1 },
            runAt: new Date(Date.now() + backoff(attempts)),
          },
        });
      }
    }
  } catch (error) {
    failed = true;
    if (error instanceof GoogleCalendarError && error.reauthorize) {
      await db.googleCalendarConnection.updateMany({
        where,
        data: { reauthAt: now },
      });
    }
  }

  // The cron runs every five minutes. Individual failed exports maintain
  // their own retry schedule, so they do not delay pulls or unrelated jobs.
  await db.googleCalendarConnection.updateMany({
    where,
    data: {
      ...(failed
        ? { syncFailures: { increment: 1 } }
        : { lastSyncedAt: now, syncFailures: 0 }),
      nextSyncAt: new Date(
        now.getTime() +
          (failed && signal.aborted ? backoff(syncFailures) : 4 * 60_000),
      ),
    },
  });
  return failed ? "retry" : "synced";
}

export async function runGoogleCalendarSync(
  db: PrismaClient,
  config: CalendarConfig,
) {
  const deadline = AbortSignal.timeout(43_000);
  const counts = { synced: 0, retry: 0 };
  while (!deadline.aborted) {
    // Select only still-authorized doctors and order by oldest due sync.
    const due = await db.$queryRaw<
      Array<{ doctorId: string; clinicId: string }>
    >`
      SELECT c."doctorId", c."clinicId"
      FROM "GoogleCalendarConnection" c
      JOIN "Doctor" d ON d."id" = c."doctorId" AND d."clinicId" = c."clinicId"
      JOIN "User" u ON u."id" = d."userId" AND u."role" = 'DOCTOR'
      JOIN "ClinicMember" m ON m."clinicId" = c."clinicId" AND m."userId" = u."id" AND m."role" <> 'RECEPTIONIST'
      WHERE c."nextSyncAt" <= CURRENT_TIMESTAMP AND c."reauthAt" IS NULL
        AND (c."expiresAt" IS NULL OR c."expiresAt" > CURRENT_TIMESTAMP)
        AND (c."leaseUntil" IS NULL OR c."leaseUntil" <= CURRENT_TIMESTAMP)
      ORDER BY c."nextSyncAt", c."doctorId"
      LIMIT 8
    `;
    if (!due.length || deadline.aborted) break;
    const results = await Promise.allSettled(
      due.map(async ({ doctorId, clinicId }) => {
        try {
          return await withCalendarLease(
            db,
            doctorId,
            clinicId,
            (connection) =>
              syncConnection(
                db,
                config,
                connection,
                AbortSignal.any([deadline, AbortSignal.timeout(20_000)]),
              ),
            true,
          );
        } catch (error) {
          if (error instanceof CalendarLeaseBusy) return null;
          throw error;
        }
      }),
    );
    let progressed = false;
    for (const result of results) {
      if (result.status === "rejected") {
        counts.retry++;
      } else if (result.value) {
        counts[result.value]++;
        progressed = true;
      }
    }
    if (!progressed) break;
  }
  return counts;
}
