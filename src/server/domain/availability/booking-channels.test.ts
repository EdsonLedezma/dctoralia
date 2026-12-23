import type { Prisma, PrismaClient } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDoctorAvailability } from "./doctor-availability";
import { createGuestBooking } from "../booking/guest-booking";
import {
  executeVoiceAppointment,
  voiceAvailability,
} from "../voice/voice-appointments";
import type { VoiceLine } from "../voice/voice-context";

const env = vi.hoisted(() => ({
  APP_URL: "https://dopilot.example",
  GOOGLE_CLIENT_ID: undefined as string | undefined,
  GOOGLE_CLIENT_SECRET: "test-secret",
  GOOGLE_CALENDAR_TOKEN_KEY: "ac".repeat(32),
}));
vi.mock("~/env", () => ({ env }));

const now = new Date("2026-12-01T14:00:00Z");
const date = "2026-12-01";
const timezone = "America/Mexico_City";
const line = {
  id: "line",
  doctorId: "doctor",
  clinicId: "clinic",
  mutationsEnabled: true,
  clinic: { timezone },
} as VoiceLine;

function fixture() {
  const location = {
    id: "site",
    clinicId: line.clinicId,
    isActive: true,
    name: "Consultorio",
    address: "Reforma 1",
  };
  const appointment = {
    id: "appointment",
    clinicId: line.clinicId,
    clinic: { timezone },
    location: null,
    doctor: {
      clinic: { timezone },
      phone: "+525512345678",
      bookingSettings: null,
    },
    date: new Date("2026-12-01T00:00:00Z"),
    time: "09:00",
    duration: 30,
    status: "CONFIRMED",
  };
  const tx = {
    doctor: {
      findFirst: vi.fn().mockResolvedValue({
        id: line.doctorId,
        clinicId: line.clinicId,
        clinic: { timezone, id: line.clinicId, locations: [location] },
      }),
    },
    doctorBookingSettings: { findUnique: vi.fn().mockResolvedValue(null) },
    voiceAgentLine: {
      findFirst: vi.fn().mockResolvedValue({ clinic: { timezone } }),
    },
    voiceCallSession: {
      findUnique: vi.fn().mockResolvedValue({
        id: "session",
        lineId: line.id,
        patientId: "patient",
        expiresAt: new Date("2026-12-01T17:00:00Z"),
      }),
    },
    voiceToolOperation: { findUnique: vi.fn().mockResolvedValue(null) },
    patient: { findUnique: vi.fn().mockResolvedValue({ id: "patient" }) },
    service: {
      findFirst: vi.fn().mockResolvedValue({ name: "Consulta", duration: 30 }),
    },
    schedule: {
      findMany: vi.fn().mockResolvedValue([
        {
          dayOfWeek: 2,
          startTime: "09:00",
          endTime: "12:00",
          locationId: location.id,
          clinicId: line.clinicId,
        },
      ]),
    },
    scheduleException: {
      findMany: vi.fn().mockResolvedValue([
        {
          startsAt: new Date("2026-12-01T16:00:00Z"),
          endsAt: new Date("2026-12-01T17:00:00Z"),
        },
      ]),
    },
    googleCalendarBusyBlock: { findMany: vi.fn().mockResolvedValue([]) },
    appointment: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(appointment),
      findUnique: vi.fn().mockResolvedValue(appointment),
      create: vi.fn(),
      update: vi.fn(),
    },
    appointmentLifecycleEvent: { findFirst: vi.fn().mockResolvedValue(null) },
    clinicalEncounter: { findFirst: vi.fn().mockResolvedValue(null) },
  };
  const db = {
    ...tx,
    $transaction: (
      callback: (client: Prisma.TransactionClient) => Promise<unknown>,
    ) => callback(tx as unknown as Prisma.TransactionClient),
  } as unknown as PrismaClient;
  return { db, tx };
}

describe("booking channels with schedule exceptions", () => {
  beforeEach(() => vi.useFakeTimers().setSystemTime(now));
  afterEach(() => vi.useRealTimers());

  it.each([true, false])(
    "rejects a blocked booking (publicRequest: %s)",
    async (publicRequest) => {
      const { db, tx } = fixture();
      await expect(
        createGuestBooking(
          db,
          {
            doctorId: line.doctorId,
            serviceId: "service",
            date,
            time: "10:00",
            name: "Paciente de prueba",
            phone: "+525512345678",
            contactConsent: false,
          },
          {
            publicRequest,
            ...(publicRequest ? {} : { clinicId: line.clinicId }),
          },
        ),
      ).rejects.toMatchObject({
        status: 409,
        message: "Ese horario no está disponible. Elige otro.",
      });
      expect(tx.scheduleException.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            doctorId: line.doctorId,
            clinicId: line.clinicId,
          }),
        }),
      );
      expect(tx.appointment.create).not.toHaveBeenCalled();
    },
  );

  it("releases an unpaid hold at its expiration for every booking channel", async () => {
    const { tx } = fixture();
    const holdUntil = new Date("2026-12-01T14:05:00Z");
    tx.appointment.findMany.mockImplementation(
      (query?: {
        where: {
          AND: [
            {
              OR: [
                { paymentHoldUntil: null },
                { paymentHoldUntil: { gt: Date } },
              ];
            },
          ];
        };
      }) => {
        const cutoff = query?.where.AND[0].OR[1].paymentHoldUntil.gt;
        return Promise.resolve(
          cutoff && holdUntil > cutoff
            ? [{ date: new Date("2026-12-01"), time: "09:00", duration: 30 }]
            : [],
        );
      },
    );
    const availability = (reference: Date) =>
      getDoctorAvailability(tx as unknown as Prisma.TransactionClient, {
        doctorId: line.doctorId,
        startDate: date,
        duration: 30,
        candidateTime: "09:00",
        now: reference,
      });
    expect(await availability(now)).toMatchObject([{ available: false }]);
    expect(await availability(holdUntil)).toMatchObject([{ available: true }]);
  });

  it("voice omits the blocked slots and rejects both create and reschedule", async () => {
    const { db, tx } = fixture();
    await expect(
      voiceAvailability(db, line, "service", date),
    ).resolves.toMatchObject({
      slots: ["09:00", "09:15", "09:30", "11:00", "11:15", "11:30"],
    });
    await expect(
      executeVoiceAppointment(db, line, "call", {
        name: "create_appointment",
        serviceId: "service",
        date,
        time: "10:00",
      }),
    ).rejects.toThrow("Ese horario no está disponible");
    await expect(
      executeVoiceAppointment(db, line, "call", {
        name: "reschedule_appointment",
        appointmentId: "appointment",
        date,
        time: "10:00",
      }),
    ).rejects.toThrow("Ese horario no está disponible");
    expect(tx.appointment.create).not.toHaveBeenCalled();
    expect(tx.appointment.update).not.toHaveBeenCalled();
  });

  it("removes external busy ranges from shared availability, guest, reception and voice", async () => {
    const { db, tx } = fixture();
    env.GOOGLE_CLIENT_ID = "calendar-client";
    tx.googleCalendarBusyBlock.findMany.mockResolvedValue([
      {
        startsAt: new Date("2026-12-01T15:00:00Z"),
        endsAt: new Date("2026-12-01T16:00:00Z"),
      },
    ]);
    try {
      await expect(
        getDoctorAvailability(db, {
          doctorId: line.doctorId,
          clinicId: line.clinicId,
          startDate: date,
          candidateTime: "09:00",
          duration: 30,
        }),
      ).resolves.toEqual([]);
      await expect(
        voiceAvailability(db, line, "service", date),
      ).resolves.toMatchObject({
        slots: ["11:00", "11:15", "11:30"],
      });
      for (const publicRequest of [true, false]) {
        await expect(
          createGuestBooking(
            db,
            {
              doctorId: line.doctorId,
              serviceId: "service",
              date,
              time: "09:00",
              name: "Paciente de prueba",
              phone: "+525512345678",
              contactConsent: false,
            },
            {
              publicRequest,
              ...(publicRequest ? {} : { clinicId: line.clinicId }),
            },
          ),
        ).rejects.toMatchObject({ status: 409 });
      }
      expect(tx.appointment.create).not.toHaveBeenCalled();
    } finally {
      env.GOOGLE_CLIENT_ID = undefined;
    }
  });
});
