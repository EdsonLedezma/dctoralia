import { describe, expect, it, vi } from "vitest";

import {
  buildCalendarFeed,
  calendarTokenHash,
  escapeIcsText,
  newCalendarToken,
  type CalendarAppointment,
} from "./ics";

vi.mock("~/env", () => ({ env: {} }));

const appointment: CalendarAppointment = {
  id: "appointment",
  date: new Date("2026-12-24T00:00:00Z"),
  time: "09:00",
  duration: 25,
  status: "CONFIRMED",
  updatedAt: new Date("2026-12-22T10:10:20Z"),
  patientName: "María Elena López Pérez",
  locationName: "Sede, norte; piso 2\\A\r\nEND:VEVENT",
  timeZone: "America/Tijuana",
};
const now = new Date("2026-12-23T00:00:00Z");

describe("suscripción iCalendar", () => {
  it("escapes text, includes only initials, and renders the time of the consultorio in UTC", () => {
    const feed = buildCalendarFeed([appointment], now);
    expect(escapeIcsText(appointment.locationName ?? "")).toBe(
      "Sede\\, norte\\; piso 2\\\\A\\nEND:VEVENT",
    );
    expect(feed).toContain(
      "LOCATION:Sede\\, norte\\; piso 2\\\\A\\nEND:VEVENT\r\n",
    );
    expect(feed).toContain("SUMMARY:Consulta – M. E. L. P.\r\n");
    expect(feed).toContain("DTSTART:20261224T170000Z\r\n");
    expect(feed).toContain("DTEND:20261224T172500Z\r\n");
    expect(feed).not.toContain("María");
    expect(feed.match(/^END:VEVENT$/gm)).toHaveLength(1);
    expect(feed.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("folds text by UTF-8 byte length without damaging multibyte characters and excludes past events", () => {
    const locationName = "Consultorio " + "á".repeat(90);
    const feed = buildCalendarFeed(
      [
        { ...appointment, date: new Date("2026-12-01T00:00:00Z") },
        {
          ...appointment,
          locationName,
          date: new Date("2027-07-01T00:00:00Z"),
        },
        {
          ...appointment,
          locationName,
          date: new Date("2027-07-01T00:00:00Z"),
          status: "PENDING",
        },
        { ...appointment, locationName },
      ],
      now,
    );
    expect(
      feed.split("\r\n").every((line) => Buffer.byteLength(line, "utf8") <= 75),
    ).toBe(true);
    expect(feed.replace(/\r\n /g, "")).toContain(`LOCATION:${locationName}`);
    expect(feed.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  it("generates a new URL-safe secret and derives a stable hash for lookup", () => {
    const token = newCalendarToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newCalendarToken()).not.toBe(token);
    expect(calendarTokenHash(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(calendarTokenHash(token)).toBe(calendarTokenHash(token));
  });
});
