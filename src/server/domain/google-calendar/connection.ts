import { randomUUID } from "node:crypto";
import type {
  GoogleCalendarConnection,
  Prisma,
  PrismaClient,
  Role,
} from "@prisma/client";
import { doctorOwnedScheduleScope } from "../authorization/access-policy";
import type { WorkspaceContext } from "../workspaces/workspace-context";
import type { CalendarConfig } from "./config";
import { decryptRefreshToken, encryptRefreshToken } from "./credentials";
import { GoogleCalendarError, type GoogleClient } from "./google-client";

export function ownedCalendarDoctor(
  db: Prisma.TransactionClient,
  user: { id: string; role: Role } | undefined,
  workspace: WorkspaceContext | null,
) {
  if (!user || !workspace) return null;
  const scope = doctorOwnedScheduleScope({
    ...user,
    receptionist: workspace.membershipRole === "RECEPTIONIST",
  });
  if (!scope) return null;
  return db.doctor.findFirst({
    where: {
      userId: user.id,
      clinicId: workspace.clinicId,
      user: { role: "DOCTOR" },
    },
    select: { id: true, clinicId: true },
  });
}

export function connectionWhere(doctorId: string, clinicId: string) {
  return {
    doctorId,
    clinicId,
    doctor: {
      clinicId,
      user: {
        role: "DOCTOR",
        clinicMemberships: {
          some: { clinicId, role: { not: "RECEPTIONIST" } },
        },
      },
    },
  } satisfies Prisma.GoogleCalendarConnectionWhereUniqueInput;
}

export class CalendarLeaseBusy extends Error {}
export class GoogleAccountMismatch extends Error {}

export async function withCalendarLease<T>(
  db: PrismaClient,
  doctorId: string,
  clinicId: string,
  run: (connection: GoogleCalendarConnection) => Promise<T>,
  dueOnly = false,
) {
  const now = new Date();
  const leaseId = randomUUID();
  const where = connectionWhere(doctorId, clinicId);
  const claim = await db.googleCalendarConnection.updateMany({
    where: {
      ...where,
      ...(dueOnly ? { nextSyncAt: { lte: now }, reauthAt: null } : {}),
      OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
    },
    data: { leaseId, leaseUntil: new Date(now.getTime() + 90_000) },
  });
  if (!claim.count) throw new CalendarLeaseBusy();
  try {
    return await run(
      await db.googleCalendarConnection.findUniqueOrThrow({
        where: { ...where, leaseId },
      }),
    );
  } finally {
    await db.googleCalendarConnection.updateMany({
      where: { doctorId, leaseId },
      data: { leaseId: null, leaseUntil: null },
    });
  }
}

const binding = ({
  doctorId,
  clinicId,
}: {
  doctorId: string;
  clinicId: string;
}) => JSON.stringify([doctorId, clinicId]);

export async function saveGrant(
  db: PrismaClient,
  config: CalendarConfig,
  doctorId: string,
  clinicId: string,
  grant: Awaited<ReturnType<GoogleClient["exchange"]>>,
) {
  const where = connectionWhere(doctorId, clinicId);
  const now = new Date();
  const data = {
    googleSubject: grant.identity.sub,
    email: grant.identity.email,
    refreshToken: encryptRefreshToken(
      config.key,
      grant.refreshToken,
      binding(where),
    ),
    expiresAt: grant.expiresIn
      ? new Date(now.getTime() + grant.expiresIn * 1000)
      : null,
    reauthAt: null,
    nextSyncAt: now,
    syncFailures: 0,
  };
  const result = await db.googleCalendarConnection.createMany({
    data: { doctorId, clinicId, ...data },
    skipDuplicates: true,
  });
  if (result.count) return;
  await withCalendarLease(db, doctorId, clinicId, async (connection) => {
    if (connection.googleSubject !== grant.identity.sub)
      throw new GoogleAccountMismatch();
    await db.googleCalendarConnection.update({ where, data });
  });
}

export function needsReauthorization(
  connection: { expiresAt: Date | null; reauthAt: Date | null },
  now = new Date(),
) {
  return (
    !!connection.reauthAt ||
    (!!connection.expiresAt && connection.expiresAt <= now)
  );
}

export async function calendarAccessToken(
  db: PrismaClient,
  config: CalendarConfig,
  google: Pick<GoogleClient, "refresh">,
  connection: GoogleCalendarConnection,
) {
  if (needsReauthorization(connection))
    throw new GoogleCalendarError(401, true);
  const refreshToken = decryptRefreshToken(
    config.key,
    connection.refreshToken,
    binding(connection),
  );
  try {
    const response = await google.refresh(refreshToken);
    // Google normally keeps the existing refresh token. Persist it if rotated.
    if (response.refresh_token || response.refresh_token_expires_in) {
      await db.googleCalendarConnection.updateMany({
        where: {
          doctorId: connection.doctorId,
          refreshToken: connection.refreshToken,
        },
        data: {
          refreshToken: response.refresh_token
            ? encryptRefreshToken(
                config.key,
                response.refresh_token,
                binding(connection),
              )
            : undefined,
          expiresAt: response.refresh_token_expires_in
            ? new Date(Date.now() + response.refresh_token_expires_in * 1000)
            : response.refresh_token
              ? null
              : undefined,
        },
      });
    }
    return response.access_token;
  } catch (error) {
    if (error instanceof GoogleCalendarError && error.reauthorize) {
      await db.googleCalendarConnection.updateMany({
        where: {
          doctorId: connection.doctorId,
          refreshToken: connection.refreshToken,
        },
        data: { reauthAt: new Date() },
      });
    }
    throw error;
  }
}

export async function disconnectCalendar(
  db: PrismaClient,
  config: CalendarConfig,
  google: Pick<GoogleClient, "revoke">,
  connection: GoogleCalendarConnection,
) {
  const refreshToken = decryptRefreshToken(
    config.key,
    connection.refreshToken,
    binding(connection),
  );
  await google.revoke(refreshToken);
  await db.googleCalendarConnection.delete({
    where: connectionWhere(connection.doctorId, connection.clinicId),
  });
}

export function saveCalendarPreferences(
  db: PrismaClient,
  connection: GoogleCalendarConnection,
  destinationId: string | null,
  sourceIds: string[],
) {
  const { doctorId, clinicId } = connection;
  return db.$transaction(async (tx) => {
    await tx.googleCalendarConnection.update({
      where: connectionWhere(doctorId, clinicId),
      data: { destinationId, nextSyncAt: new Date(), syncFailures: 0 },
    });
    await tx.googleCalendarSource.deleteMany({
      where: { doctorId, calendarId: { notIn: sourceIds } },
    });
    await tx.googleCalendarSource.createMany({
      data: sourceIds.map((calendarId) => ({ doctorId, calendarId })),
      skipDuplicates: true,
    });
    if (connection.destinationId === destinationId) return;
    // Queue existing exports (including a possible partial push) and all
    // upcoming appointments. Use one upsert statement so concurrent booking
    // inserts and status changes coalesce with this initial import.
    await tx.$executeRaw`
      INSERT INTO "GoogleCalendarJob" ("doctorId", "appointmentId")
      SELECT ${doctorId}, id FROM (
        SELECT "id" FROM "Appointment"
        WHERE "doctorId" = ${doctorId}
          AND ("clinicId" = ${clinicId} OR "clinicId" IS NULL)
          AND "status" IN ('PENDING', 'CONFIRMED')
          AND "date" >= CURRENT_TIMESTAMP - interval '2 days'
          AND ${destinationId}::text IS NOT NULL
        UNION
        SELECT "appointmentId" FROM "GoogleCalendarEventLink"
        WHERE "doctorId" = ${doctorId} AND "clinicId" = ${clinicId}
          AND "googleSubject" = ${connection.googleSubject}
      ) AS appointments(id)
      ON CONFLICT ("doctorId", "appointmentId") DO UPDATE SET
        "revision" = "GoogleCalendarJob"."revision" + 1, "attempts" = 0, "runAt" = CURRENT_TIMESTAMP
    `;
  });
}
