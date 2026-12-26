import type { GoogleCalendarSource, PrismaClient } from "@prisma/client";
import {
  clinicBoundary,
  clinicInstant,
  resolveTimeZone,
} from "../availability/clinic-time";
import {
  GoogleCalendarError,
  type GoogleClient,
  type GoogleEventPage,
} from "./google-client";

const day = 86_400_000;
type EventDate = NonNullable<GoogleEventPage["items"][number]["start"]>;

function eventInstant(value: EventDate | undefined, calendarZone: string) {
  if (!value) return null;
  const zone = resolveTimeZone(value.timeZone ?? calendarZone);
  if (value.date) return clinicBoundary(value.date, 0, zone);
  if (!value.dateTime) return null;
  if (/(Z|[+-]\d{2}:\d{2})$/i.test(value.dateTime))
    return new Date(value.dateTime);
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(:\d{2}(?:\.\d+)?)?$/.exec(
    value.dateTime,
  );
  if (!match?.[1] || !match[2]) return null;
  const minute = clinicInstant(match[1], match[2], zone);
  return (
    minute &&
    new Date(minute.getTime() + Number(match[3]?.slice(1) ?? 0) * 1000)
  );
}

function busyTimes(
  event: GoogleEventPage["items"][number],
  calendarZone: string,
  start: Date,
  end: Date,
) {
  if (
    event.status === "cancelled" ||
    event.transparency === "transparent" ||
    event.eventType === "workingLocation" ||
    event.attendees?.some(
      (attendee) => attendee.self && attendee.responseStatus === "declined",
    ) ||
    event.extendedProperties?.private?.dopilot === "appointment" ||
    event.extendedProperties?.shared?.dopilot === "appointment" ||
    event.iCalUID?.endsWith("@dopilot")
  )
    return null;
  const startsAt = eventInstant(event.start, calendarZone);
  const endsAt = eventInstant(event.end, calendarZone);
  return startsAt &&
    endsAt &&
    startsAt < endsAt &&
    startsAt < end &&
    endsAt > start
    ? { startsAt, endsAt }
    : null;
}

export async function readCalendarChanges(
  google: Pick<GoogleClient, "listEvents">,
  accessToken: string,
  source: Pick<
    GoogleCalendarSource,
    "calendarId" | "syncToken" | "refreshedAt"
  >,
  now: Date,
) {
  const end = new Date(now.getTime() + 60 * day);
  async function list(syncToken: string | null) {
    const changes = new Map<string, ReturnType<typeof busyTimes>>();
    const params = new URLSearchParams({
      singleEvents: "true",
      showDeleted: "true",
      maxResults: "2500",
      fields:
        "timeZone,nextPageToken,nextSyncToken,items(id,iCalUID,status,transparency,eventType,start,end,attendees(self,responseStatus),extendedProperties)",
    });
    if (syncToken) params.set("syncToken", syncToken);
    else {
      params.set("timeMin", now.toISOString());
      params.set("timeMax", end.toISOString());
    }
    let refreshedToken: string | undefined;
    let pageToken: string | undefined;
    do {
      if (pageToken) params.set("pageToken", pageToken);
      const page = await google.listEvents(
        accessToken,
        source.calendarId,
        params,
      );
      pageToken = page.nextPageToken;
      refreshedToken = page.nextSyncToken;
      for (const event of page.items) {
        changes.set(
          event.id,
          busyTimes(event, page.timeZone ?? "UTC", now, end),
        );
      }
    } while (pageToken);
    if (!refreshedToken)
      throw new Error(
        "Google Calendar no devolvió un cursor de sincronización.",
      );
    return { changes, syncToken: refreshedToken, full: !syncToken };
  }
  // Refresh the rolling horizon daily to include events that entered it
  // without being edited. Incremental requests cannot include time bounds.
  const token =
    source.refreshedAt && now.getTime() - source.refreshedAt.getTime() < day
      ? source.syncToken
      : null;
  try {
    return await list(token);
  } catch (error) {
    if (
      !token ||
      !(error instanceof GoogleCalendarError) ||
      error.status !== 410
    )
      throw error;
    return list(null);
  }
}

export async function syncBusyCalendar(
  db: PrismaClient,
  google: Pick<GoogleClient, "listEvents">,
  accessToken: string,
  source: GoogleCalendarSource,
  now: Date,
) {
  const { changes, syncToken, full } = await readCalendarChanges(
    google,
    accessToken,
    source,
    now,
  );
  const { doctorId, calendarId } = source;
  // Commit blocks and cursor together, retaining the old snapshot if a page
  // or the full refresh fails.
  await db.$transaction(async (tx) => {
    const scope = { doctorId, calendarId };
    await tx.googleCalendarBusyBlock.deleteMany({
      where: {
        ...scope,
        ...(full
          ? {}
          : {
              OR: [
                { eventId: { in: [...changes.keys()] } },
                { endsAt: { lte: now } },
              ],
            }),
      },
    });
    await tx.googleCalendarBusyBlock.createMany({
      data: [...changes].flatMap(([eventId, busy]) =>
        busy ? [{ ...scope, eventId, ...busy }] : [],
      ),
    });
    await tx.googleCalendarSource.update({
      where: { doctorId_calendarId: scope },
      data: { syncToken, refreshedAt: full ? now : undefined },
    });
  });
}
