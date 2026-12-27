import type { GoogleCalendarJob, PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { googleCalendarConfig } from "./config";
import {
  decryptRefreshToken,
  encryptRefreshToken,
  newOAuthAttempt,
  verifyOAuthAttempt,
} from "./credentials";
import { googleClient, GoogleCalendarError } from "./google-client";
import { readCalendarChanges } from "./pull";
import { appointmentEvent, pushAppointment } from "./push";

const env = vi.hoisted(() => ({
  DAILY_API_KEY: undefined as string | undefined,
}));
vi.mock("~/env", () => ({ env }));

const key = Buffer.alloc(32, 8);
const origin = "https://dopilot.example";
const settings = {
  GOOGLE_CLIENT_ID: "client",
  GOOGLE_CLIENT_SECRET: "secret",
  GOOGLE_CALENDAR_TOKEN_KEY: key.toString("hex"),
  APP_URL: origin,
};
const config = googleCalendarConfig(settings)!;

describe("Google Calendar credentials", () => {
  it("is disabled unless all required variables and a 32-byte key are present", () => {
    expect(googleCalendarConfig()).toBeNull();
    expect(
      googleCalendarConfig({ ...settings, GOOGLE_CALENDAR_TOKEN_KEY: "wrong" }),
    ).toBeNull();
    expect(config.redirectUri).toBe(
      `${origin}/api/integrations/google-calendar/callback`,
    );
  });

  it("encrypts with fresh IVs and authenticates the token and its owner", () => {
    const token = "sample-secret-refresh-token";
    const sealed = encryptRefreshToken(key, token, "doctor-a");
    expect(sealed).not.toContain(token);
    expect(sealed).not.toBe(encryptRefreshToken(key, token, "doctor-a"));
    expect(decryptRefreshToken(key, sealed, "doctor-a")).toBe(token);
    expect(() => decryptRefreshToken(key, sealed, "doctor-b")).toThrow();
    const [iv, tag, ciphertext] = sealed.split(".");
    const corrupted = Buffer.from(ciphertext!, "base64url");
    corrupted.writeUInt8(corrupted.readUInt8(0) ^ 1);
    expect(() =>
      decryptRefreshToken(
        key,
        `${iv}.${tag}.${corrupted.toString("base64url")}`,
        "doctor-a",
      ),
    ).toThrow();
  });

  it("binds PKCE to the signed doctor, clinic and attempt and expires after 10 minutes", () => {
    const attempt = newOAuthAttempt(key, "doctor-a", "clinic-a", 1000);
    const another = newOAuthAttempt(key, "doctor-a", "clinic-a", 1000);
    expect(
      verifyOAuthAttempt(key, attempt.state, attempt.cookie, 2000),
    ).toMatchObject({
      doctorId: "doctor-a",
      clinicId: "clinic-a",
      verifier: attempt.cookie.split(".")[1],
    });
    expect(
      verifyOAuthAttempt(key, attempt.state, another.cookie, 2000),
    ).toBeNull();
    expect(
      verifyOAuthAttempt(
        key,
        another.state.split(".")[0] + "." + attempt.state.split(".")[1],
        attempt.cookie,
        2000,
      ),
    ).toBeNull();
    expect(
      verifyOAuthAttempt(key, attempt.state, attempt.cookie, 601_000),
    ).toBeNull();
  });
});

describe("Google Calendar inbound sync", () => {
  const now = new Date("2026-12-24T09:00:00Z");
  const source = { calendarId: "test", syncToken: "old", refreshedAt: now };
  const dayEvent = {
    start: { date: "2026-12-25" },
    end: { date: "2026-12-26" },
  };

  it("loads all incremental pages, excludes exported, transparent and declined events, and keeps all-day boundaries", async () => {
    const requests: URLSearchParams[] = [];
    const google = {
      listEvents: vi.fn(
        async (_token: string, _id: string, params: URLSearchParams) => {
          requests.push(new URLSearchParams(params));
          if (params.get("pageToken")) {
            return {
              nextSyncToken: "new",
              items: [
                { ...dayEvent, id: "transparent", transparency: "transparent" },
                {
                  ...dayEvent,
                  id: "declined",
                  attendees: [{ self: true, responseStatus: "declined" }],
                },
                { id: "deleted", status: "cancelled" },
              ],
            };
          }
          return {
            timeZone: "America/Mexico_City",
            nextPageToken: "p2",
            items: [
              { ...dayEvent, id: "all-day" },
              {
                ...dayEvent,
                id: "own",
                extendedProperties: { shared: { dopilot: "appointment" } },
              },
              { ...dayEvent, id: "ics", iCalUID: "event@dopilot" },
            ],
          };
        },
      ),
    };
    const result = await readCalendarChanges(google, "access", source, now);
    expect(
      requests.map((params) => [
        params.get("syncToken"),
        params.get("pageToken"),
        params.get("timeMin"),
      ]),
    ).toEqual([
      ["old", null, null],
      ["old", "p2", null],
    ]);
    expect(result.full).toBe(false);
    expect(result.syncToken).toBe("new");
    expect([...result.changes]).toEqual([
      [
        "all-day",
        {
          startsAt: new Date("2026-12-25T06:00:00Z"),
          endsAt: new Date("2026-12-26T06:00:00Z"),
        },
      ],
      ["own", null],
      ["ics", null],
      ["transparent", null],
      ["declined", null],
      ["deleted", null],
    ]);
  });

  it("discards partial deltas and starts a new 60-day snapshot after 410", async () => {
    const listEvents = vi.fn(
      async (_token: string, _id: string, params: URLSearchParams) => {
        if (params.has("pageToken")) throw new GoogleCalendarError(410);
        if (params.has("syncToken"))
          return {
            nextPageToken: "p2",
            items: [{ id: "removed", status: "cancelled" }],
          };
        expect(params.get("timeMin")).toBe(now.toISOString());
        expect(params.get("timeMax")).toBe("2027-02-22T09:00:00.000Z");
        return { nextSyncToken: "fresh", items: [] };
      },
    );
    await expect(
      readCalendarChanges({ listEvents }, "access", source, now),
    ).resolves.toEqual({
      full: true,
      syncToken: "fresh",
      changes: new Map(),
    });
    expect(listEvents).toHaveBeenCalledTimes(3);
  });
});

describe("Google Calendar outbound sync", () => {
  const appointment = {
    id: "appointment",
    date: new Date("2026-12-24T00:00:00Z"),
    time: "09:00",
    duration: 30,
    status: "CONFIRMED" as const,
    locationName: "Sede Norte",
    locationAddress: "Reforma 123",
    clinic: { timezone: "America/Mexico_City" },
    doctor: { clinic: null },
    location: null,
    patient: { user: { name: "Érika Pérez" } },
    notes: "Diagnóstico privado",
  };

  it("exports initials and consultorio without patient name, clinical fields or invitations", () => {
    const event = appointmentEvent(
      {
        ...appointment,
        patientName: appointment.patient.user.name,
        timezone: appointment.clinic.timezone,
      },
      origin,
    );
    expect(event).toEqual({
      summary: "Consulta – É. P.",
      location: "Sede Norte, Reforma 123",
      description: `${origin}/dashboard/appointments?appointmentId=appointment`,
      start: { dateTime: "2026-12-24T15:00:00.000Z" },
      end: { dateTime: "2026-12-24T15:30:00.000Z" },
      status: "confirmed",
      visibility: "private",
      extendedProperties: { shared: { dopilot: "appointment" } },
      reminders: { useDefault: false },
    });
    expect(JSON.stringify(event)).not.toMatch(
      /Érika|Pérez|Diagnóstico|attendees/,
    );
  });

  it("adds the Docallia video room link without a meeting or guest credential", () => {
    env.DAILY_API_KEY = "mock-daily-key";
    try {
      const event = appointmentEvent(
        {
          ...appointment,
          modality: "VIDEO",
          patientName: appointment.patient.user.name,
          timezone: appointment.clinic.timezone,
        },
        origin,
      );
      expect(event).toMatchObject({
        location: "Consulta por video",
        description: `${origin}/consulta/appointment`,
      });
    } finally {
      env.DAILY_API_KEY = undefined;
    }
  });

  it("persists the event ID across a lost insert response and acknowledges only the read job revision", async () => {
    let linked: { calendarId: string; googleEventId: string } | null = null;
    const create = vi.fn(
      ({ data }: { data: { calendarId: string; googleEventId: string } }) => {
        linked = data;
        return data;
      },
    );
    const deleteMany = vi.fn();
    const db = {
      appointment: { findFirst: vi.fn().mockResolvedValue(appointment) },
      googleCalendarEventLink: { findUnique: vi.fn(() => linked), create },
      googleCalendarJob: { deleteMany },
    } as unknown as PrismaClient;
    const records = new Set<string>();
    const http = vi.fn<typeof fetch>(async (input, init) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { id: string };
        records.add(body.id);
        throw new Error("Network response lost");
      }
      const url = new URL(String(input));
      const id = url.pathname.split("/").at(-1)!;
      return new Response(null, { status: records.has(id) ? 200 : 404 });
    });
    const connection = {
      doctorId: "doctor",
      clinicId: "clinic",
      googleSubject: "account",
      destinationId: "calendar",
    };
    const job: GoogleCalendarJob = {
      doctorId: "doctor",
      appointmentId: "appointment",
      revision: 2,
      attempts: 0,
      runAt: new Date(),
    };
    const google = googleClient(config, http);
    await expect(
      pushAppointment(db, google, "access", connection, job, origin),
    ).rejects.toThrow("Network response lost");
    expect(deleteMany).not.toHaveBeenCalled();
    await pushAppointment(db, google, "access", connection, job, origin);
    expect(records.size).toBe(1);
    expect(create).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { doctorId: "doctor", appointmentId: "appointment", revision: 2 },
    });
  });
});
