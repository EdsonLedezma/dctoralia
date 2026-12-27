import { describe, expect, it, vi } from "vitest";

import {
  cancellationPolicy,
  cancellationPolicyMessage,
} from "./cancellation-policy";

vi.mock("~/env", () => ({ env: {} }));

const appointment = {
  clinicId: "clinic",
  clinic: { timezone: "America/Mexico_City" },
  location: { timezone: "America/Tijuana" },
  doctor: {
    clinic: { timezone: "America/Chihuahua" },
    phone: "+525511111111",
    bookingSettings: {
      clinicId: "clinic",
      supportPhone: "+526641234567",
      cancellationNoticeHours: 24,
    },
  },
  date: new Date("2026-12-24T00:00:00Z"),
  time: "09:00",
};

describe("anticipación de cancelación y reagenda", () => {
  it("honors the booking timezone and allows changes at exactly the deadline", () => {
    const policy = cancellationPolicy(appointment);
    expect(policy.deadline?.toISOString()).toBe("2026-12-23T15:00:00.000Z");
    expect(
      cancellationPolicyMessage(policy, new Date("2026-12-23T14:59:59Z")),
    ).toBeNull();
    expect(
      cancellationPolicyMessage(policy, new Date("2026-12-23T15:00:00Z")),
    ).toBeNull();
    expect(
      cancellationPolicyMessage(policy, new Date("2026-12-23T15:00:00.001Z")),
    ).toMatch(/24 horas.*\+526641234567/);
  });

  it("falls back to the doctor's clinic and then to the location for legacy visits", () => {
    const legacy = { ...appointment, clinic: null, clinicId: null };
    expect(cancellationPolicy(legacy).start.toISOString()).toBe(
      "2026-12-24T15:00:00.000Z",
    );
    expect(
      cancellationPolicy({
        ...legacy,
        doctor: { ...legacy.doctor, clinic: null },
      }).start.toISOString(),
    ).toBe("2026-12-24T17:00:00.000Z");
  });

  it("sets no restriction for existing default settings and ignores settings from another clinic", () => {
    const otherClinic = cancellationPolicy({
      ...appointment,
      clinicId: "other",
    });
    const legacy = cancellationPolicy({
      ...appointment,
      doctor: { ...appointment.doctor, bookingSettings: null },
    });
    const zero = cancellationPolicy({
      ...appointment,
      doctor: {
        ...appointment.doctor,
        bookingSettings: {
          ...appointment.doctor.bookingSettings,
          cancellationNoticeHours: 0,
        },
      },
    });
    for (const policy of [otherClinic, legacy, zero]) {
      expect(policy.deadline).toBeNull();
      expect(
        cancellationPolicyMessage(policy, new Date("2026-12-24T16:59:59Z")),
      ).toBeNull();
    }
    expect(otherClinic.phone).toBe(appointment.doctor.phone);
  });
});
