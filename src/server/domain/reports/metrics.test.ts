import { describe, expect, it } from "vitest";
import { appointmentMetrics, reportBounds, scheduleMinutes } from "./metrics";

describe("métricas operativas", () => {
  it("delimita días locales inclusivos y mide la jornada en minutos reales durante DST", () => {
    const bounds = reportBounds("2026-03-08", "2026-03-08", "America/Tijuana")!;
    expect(bounds.from.toISOString()).toBe("2026-03-08T08:00:00.000Z");
    expect(bounds.until.toISOString()).toBe("2026-03-09T07:00:00.000Z");
    const blocks = [
      { dayOfWeek: 0, startTime: "01:00", endTime: "04:00" },
      { dayOfWeek: 0, startTime: "03:30", endTime: "05:00" },
    ];
    const exceptions = [
      {
        startsAt: new Date("2026-03-08T10:00Z"),
        endsAt: new Date("2026-03-08T10:30Z"),
      },
      {
        startsAt: new Date("2026-03-08T10:15Z"),
        endsAt: new Date("2026-03-08T11:00Z"),
      },
    ];
    expect(scheduleMinutes(blocks, exceptions, bounds, "America/Tijuana")).toBe(
      120,
    );
    expect(
      reportBounds("2026-02-30", "2026-03-02", "America/Tijuana"),
    ).toBeNull();
    expect(
      reportBounds("2026-01-01", "2027-01-02", "America/Tijuana"),
    ).toBeNull();
  });

  it("distingue ausencias vencidas, pacientes únicos, cancelación exacta y espera real", () => {
    const timezone = "America/Mexico_City";
    const bounds = reportBounds("2027-01-04", "2027-01-04", timezone)!;
    const now = new Date("2027-01-05T00:00:00Z");
    const row = {
      doctorId: "doctor",
      date: new Date("2027-01-04"),
      duration: 30,
      createdAt: new Date("2027-01-04T15:00:00Z"),
    };
    const metrics = appointmentMetrics({
      bounds,
      timezone,
      now,
      previousPatients: new Set(["recurrente"]),
      thresholds: new Map([["doctor", 2]]),
      appointments: [
        {
          ...row,
          id: "previous",
          date: new Date("2027-01-03"),
          patientId: "otro",
          time: "23:45",
          status: "CONFIRMED",
        },
        {
          ...row,
          id: "a",
          patientId: "nueva",
          time: "09:30",
          status: "COMPLETED",
        },
        {
          ...row,
          id: "b",
          patientId: "nueva",
          time: "10:00",
          status: "COMPLETED",
        },
        {
          ...row,
          id: "c",
          patientId: "recurrente",
          time: "10:15",
          status: "COMPLETED",
        },
        {
          ...row,
          id: "d",
          patientId: "ausente",
          time: "10:45",
          status: "NO_SHOW",
        },
        {
          ...row,
          id: "e",
          patientId: "futuro",
          time: "18:00",
          status: "PENDING",
        },
        {
          ...row,
          id: "f",
          patientId: "cancelado",
          time: "11:00",
          status: "CANCELLED",
        },
        {
          ...row,
          id: "g",
          patientId: "cancelado",
          time: "11:00",
          status: "CANCELLED",
        },
        {
          ...row,
          id: "h",
          patientId: "cancelado",
          time: "11:00",
          status: "CANCELLED",
        },
      ],
      cancellations: new Map([
        [
          "f",
          {
            scheduledAt: row.date,
            scheduledTime: "11:00",
            occurredAt: new Date("2027-01-04T16:00:00Z"),
            metadata: { cancellationNoticeHours: 2 },
          },
        ],
        [
          "g",
          {
            scheduledAt: row.date,
            scheduledTime: "11:00",
            occurredAt: new Date("2027-01-04T15:00:00Z"),
            metadata: null,
          },
        ],
      ]),
    });
    expect(metrics).toEqual({
      statuses: {
        PENDING: 1,
        CONFIRMED: 0,
        CANCELLED: 3,
        COMPLETED: 3,
        NO_SHOW: 1,
      },
      due: 4,
      noShows: 1,
      noShowRate: 0.25,
      lateCancellations: 1,
      newPatients: 1,
      returningPatients: 1,
      reservedMinutes: 150,
      averageWaitMinutes: 162,
    });
  });
});
