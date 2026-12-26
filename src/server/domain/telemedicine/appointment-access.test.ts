import type { PrismaClient } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { signedPatientVideoLink } from "./access";
import { resolveVideoAccess } from "./appointment-access";

const key = "test-only-signing-secret";
vi.mock("~/env", () => ({ env: { AUTH_SECRET: "test-only-signing-secret" } }));

const appointment = {
  id: "cappointment",
  clinicId: "cclinic",
  patientId: "cpatient",
  doctorId: "cdoctor",
  date: new Date("2026-12-24T00:00:00Z"),
  time: "10:00",
  duration: 30,
  status: "CONFIRMED",
  clinic: { timezone: "America/Mexico_City" },
  videoOpenedRoom: null,
  videoConsents: [],
};

function fakeDb() {
  const findFirst = vi.fn().mockResolvedValue(appointment);
  return {
    db: { appointment: { findFirst } } as unknown as PrismaClient,
    findFirst,
  };
}

afterEach(() => vi.useRealTimers());

describe("teleconsultation lobby authorization", () => {
  it("keeps a signed-link patient within the window and in the lobby until the doctor opens", async () => {
    vi.useFakeTimers();
    const { db, findFirst } = fakeDb();
    const url = new URL(
      signedPatientVideoLink(
        appointment,
        appointment.clinic.timezone,
        key,
        "https://dopilot.example",
      )!,
    );
    const input = {
      appointmentId: appointment.id,
      signature: url.hash.slice(1),
    };

    vi.setSystemTime(new Date("2026-12-24T15:49:59Z"));
    await expect(resolveVideoAccess(db, input, undefined)).resolves.toBeNull();
    vi.setSystemTime(new Date("2026-12-24T15:50:00Z"));
    const lobby = await resolveVideoAccess(db, input, undefined);
    expect(lobby).toMatchObject({
      role: "patient",
      state: "waiting",
      consented: false,
    });

    findFirst.mockResolvedValue({
      ...appointment,
      videoOpenedRoom: lobby?.room.name,
    });
    await expect(
      resolveVideoAccess(db, input, undefined),
    ).resolves.toMatchObject({ role: "patient", state: "open" });
    vi.setSystemTime(new Date("2026-12-24T16:45:00Z"));
    await expect(resolveVideoAccess(db, input, undefined)).resolves.toBeNull();
  });

  it("restricts the doctor query to the assigned user and a clinical membership", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T16:00:00Z"));
    const { db, findFirst } = fakeDb();
    await expect(
      resolveVideoAccess(
        db,
        { appointmentId: appointment.id },
        { role: "DOCTOR", id: "cdoctoruser" },
      ),
    ).resolves.toMatchObject({ role: "doctor", state: "open" });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          modality: "VIDEO",
          doctor: { userId: "cdoctoruser" },
          clinic: {
            members: {
              some: { userId: "cdoctoruser", role: { not: "RECEPTIONIST" } },
            },
          },
        }),
      }),
    );
  });
});
