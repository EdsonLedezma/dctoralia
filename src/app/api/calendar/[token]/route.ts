import { env } from "~/env";
import { appointmentVideoPath } from "~/server/domain/telemedicine/access";
import { videoEnabled } from "~/server/domain/telemedicine/modality";
import { db } from "~/server/db";
import { appointmentTimeZone } from "~/server/domain/availability/clinic-time";
import {
  buildCalendarFeed,
  calendarTokenHash,
  type CalendarAppointment,
} from "~/server/domain/calendar-feed/ics";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const rawToken = token.endsWith(".ics") ? token.slice(0, -4) : token;
  if (!/^[A-Za-z0-9_-]{43}$/.test(rawToken))
    return new Response(null, { status: 404, headers: privateHeaders });

  const tokenHash = calendarTokenHash(rawToken);
  const feed = await db.doctorCalendarFeed.findUnique({
    where: { tokenHash, doctor: { user: { role: "DOCTOR" } } },
    select: {
      doctorId: true,
      doctor: {
        select: { userId: true, clinic: { select: { timezone: true } } },
      },
    },
  });
  if (!feed)
    return new Response(null, { status: 404, headers: privateHeaders });

  const now = new Date();
  const horizon = new Date(now.getTime() + 90 * 86_400_000);
  // Appointment.date stores a calendar date separately from local wall time.
  const dates = await db.appointment.findMany({
    where: {
      doctorId: feed.doctorId,
      OR: [
        { clinicId: null },
        {
          clinic: {
            members: {
              some: {
                userId: feed.doctor.userId,
                role: { not: "RECEPTIONIST" },
              },
            },
          },
        },
      ],
      status: { in: ["PENDING", "CONFIRMED"] },
      date: {
        gte: new Date(now.getTime() - 86_400_000),
        lt: new Date(horizon.getTime() + 2 * 86_400_000),
      },
    },
    select: {
      id: true,
      date: true,
      time: true,
      duration: true,
      status: true,
      updatedAt: true,
      locationName: true,
      modality: true,
      location: { select: { name: true, timezone: true } },
      clinic: { select: { timezone: true } },
      patient: { select: { user: { select: { name: true } } } },
    },
  });
  const appointments = dates.flatMap((entry): CalendarAppointment[] =>
    entry.status === "PENDING" || entry.status === "CONFIRMED"
      ? [
          {
            ...entry,
            status: entry.status,
            patientName: entry.patient.user.name,
            locationName:
              entry.modality === "VIDEO"
                ? "Por video"
                : (entry.locationName ?? entry.location?.name ?? null),
            videoUrl:
              entry.modality === "VIDEO" && videoEnabled()
                ? new URL(
                    appointmentVideoPath(entry.id),
                    env.APP_URL ?? request.url,
                  ).toString()
                : undefined,
            timeZone: appointmentTimeZone({ ...entry, doctor: feed.doctor }),
          },
        ]
      : [],
  );
  const currentFeed = await db.doctorCalendarFeed.findUnique({
    where: { tokenHash },
    select: { doctorId: true },
  });
  if (!currentFeed)
    return new Response(null, { status: 404, headers: privateHeaders });
  return new Response(buildCalendarFeed(appointments, now, horizon), {
    headers: {
      ...privateHeaders,
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="dopilot.ics"',
      "X-Content-Type-Options": "nosniff",
    },
  });
}
