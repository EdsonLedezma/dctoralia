import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  acceptWaitlistOffer,
  advanceWaitlistRelease,
  canDispatchWaitlistMessage,
  processWaitlist,
} from "./offers";
import { enqueueWaitlistRelease } from "./releases";
import { clinicReport } from "../reports/reports";
import { reportBounds } from "../reports/metrics";
import { reportDoctorScope } from "../authorization/access-policy";

vi.mock("~/env", () => ({
  env: {
    SENT_ENABLED: "true",
    SENT_SANDBOX: "true",
    SENT_WAITLIST_OFFER_TEMPLATE: "test",
    APP_URL: "https://dopilot.example",
  },
}));

const testDbUrl = process.env.DOPILOT_WAITLIST_TEST_DATABASE_URL;
const prefix = "waitlist-test-" + randomUUID();
const timezone = "America/Mexico_City";
const now = new Date("2027-01-04T12:00:00Z");
const effectiveDay = new Date("2027-01-04");
const later = new Date("2027-01-04T12:30:00Z");

describe.skipIf(!testDbUrl)("lista de espera y reportes en PostgreSQL", () => {
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: testDbUrl }),
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  async function fixture(key: string) {
    const clinic = await db.clinic.create({
      data: { name: "Clínica de prueba", slug: prefix + "-" + key, timezone },
    });
    const clinicId = clinic.id;
    const doctor = await db.doctor.create({
      data: {
        user: { create: { role: "DOCTOR", name: "Médico de prueba" } },
        clinic: { connect: { id: clinicId } },
        specialty: "General",
        license: clinic.slug,
        phone: "5551234567",
        licenseVerificationStatus: "VERIFIED",
      },
    });
    const doctorId = doctor.id;
    const [location, service] = await Promise.all([
      db.clinicLocation.create({
        data: {
          clinicId,
          name: "Consultorio A",
          address: "Domicilio de prueba",
        },
      }),
      db.service.create({
        data: {
          clinicId,
          doctorId,
          name: "Consulta",
          description: "",
          price: 1,
          priceCents: 100,
          duration: 30,
        },
      }),
    ]);
    await db.schedule.create({
      data: {
        clinicId,
        doctorId,
        locationId: location.id,
        startTime: "09:00",
        endTime: "12:00",
        dayOfWeek: 1,
      },
    });
    const ids = { clinicId, doctorId, serviceId: service.id };
    async function entry(index: number, start = "09:00", end = "11:00") {
      const patient = await db.patient.create({
        data: {
          phone: "5551234567",
          user: { create: { name: "Paciente de prueba" } },
        },
      });
      const row = await db.waitlistEntry.create({
        data: {
          ...ids,
          patientId: patient.id,
          startDate: effectiveDay,
          endDate: effectiveDay,
          validUntil: new Date("2027-01-05T06:00:00Z"),
          createdAt: new Date(+now - (100 - index) * 60_000),
          windows: [{ start, end }],
          channel: "SMS",
        },
      });
      return { row, patient };
    }
    async function release(suffix: string) {
      const id = clinic.slug + ":" + suffix;
      await enqueueWaitlistRelease(
        db,
        {
          id,
          clinicId,
          doctorId,
          startsAt: new Date("2027-01-04T15:00:00Z"),
          endsAt: new Date("2027-01-04T15:30:00Z"),
        },
        now,
      );
      return id;
    }
    return { clinic, doctor, location, ids, release, entry };
  }

  it("ofrece al primero compatible, exige consentimiento específico y encadena al vencer exactamente", async () => {
    const f = await fixture("cascade");
    const tooLate = await f.entry(0, "10:00", "11:00");
    const first = await f.entry(1);
    const second = await f.entry(2);
    await db.patientMessageConsent.createMany({
      data: [
        {
          patientId: first.patient.id,
          clinicId: f.clinic.id,
          channel: "SMS",
          purpose: "APPOINTMENT_REMINDER",
          consentedAt: now,
        },
        {
          patientId: second.patient.id,
          clinicId: f.clinic.id,
          channel: "SMS",
          purpose: "WAITLIST_OFFER",
          consentedAt: now,
        },
      ],
    });
    const id = await f.release("released");
    expect(await f.release("released")).toBe(id);
    const concurrent = await Promise.all([
      advanceWaitlistRelease(db, id, now),
      advanceWaitlistRelease(db, id, now),
    ]);
    expect(concurrent.filter(Boolean)).toHaveLength(1);
    const firstOffer = await db.waitlistOffer.findFirstOrThrow({
      where: { releaseId: id },
    });
    expect(firstOffer.entryId).toBe(first.row.id);
    expect(
      await db.messageOutbox.count({ where: { clinicId: f.clinic.id } }),
    ).toBe(0);
    expect(await advanceWaitlistRelease(db, id, new Date(+later - 1))).toBe(
      false,
    );
    expect(
      await acceptWaitlistOffer(
        db,
        { id: firstOffer.id },
        first.patient.userId,
        later,
      ),
    ).toEqual({ status: "EXPIRED" });
    expect(await advanceWaitlistRelease(db, id, later)).toBe(true);
    const offers = await db.waitlistOffer.findMany({
      where: { releaseId: id },
      orderBy: { createdAt: "asc" },
    });
    expect(offers.map((item) => [item.entryId, item.status])).toEqual([
      [first.row.id, "EXPIRED"],
      [second.row.id, "PENDING"],
    ]);
    expect(
      await db.notification.count({
        where: { clinicId: f.clinic.id, type: "WAITLIST_OFFER" },
      }),
    ).toBe(2);
    const message = await db.messageOutbox.findFirstOrThrow({
      where: { clinicId: f.clinic.id },
    });
    expect(await canDispatchWaitlistMessage(db, message, later)).toBe(true);
    const payload = message.payload as { url: string };
    const url = new URL(payload.url);
    expect(url.pathname).toBe("/lista-de-espera/oferta");
    expect(url.search).toBe("");
    expect(
      await acceptWaitlistOffer(
        db,
        { token: url.hash.slice(1) },
        tooLate.patient.userId,
        later,
      ),
    ).toEqual({ status: "NOT_FOUND" });
    await db.patientMessageConsent.updateMany({
      where: { patientId: second.patient.id, purpose: "WAITLIST_OFFER" },
      data: { revokedAt: later },
    });
    expect(await canDispatchWaitlistMessage(db, message, later)).toBe(false);
    const accepted = await acceptWaitlistOffer(
      db,
      { token: url.hash.slice(1) },
      second.patient.userId,
      later,
    );
    expect(accepted.status).toBe("BOOKED");
    expect(
      await db.waitlistEntry.findUnique({ where: { id: tooLate.row.id } }),
    ).toMatchObject({ status: "ACTIVE" });
    await processWaitlist(db, new Date("2027-01-05T06:00Z"));
    expect(
      await db.waitlistEntry.findUnique({ where: { id: tooLate.row.id } }),
    ).toMatchObject({ status: "EXPIRED" });
  });

  it("resuelve dos aceptaciones del mismo horario y reintentos sin duplicar reservas", async () => {
    const f = await fixture("race");
    const first = await f.entry(1);
    const second = await f.entry(2);
    const r1 = await f.release("first");
    const r2 = await f.release("second");
    await advanceWaitlistRelease(db, r1, now);
    expect(await advanceWaitlistRelease(db, r2, now)).toBe(false);
    const a = await db.waitlistOffer.findFirstOrThrow({
      where: { releaseId: r1 },
    });
    // Bypass the offer worker to reproduce the acceptance race with overlapping offers.
    const b = await db.waitlistOffer.create({
      data: {
        releaseId: r2,
        entryId: second.row.id,
        serviceId: a.serviceId,
        locationId: a.locationId,
        date: a.date,
        time: a.time,
        duration: a.duration,
        expiresAt: a.expiresAt,
        tokenHash: randomUUID(),
      },
    });
    await db.waitlistEntry.update({
      where: { id: second.row.id },
      data: { status: "OFFERED" },
    });
    const references = [
      { id: a.id, user: first.patient.userId },
      { id: b.id, user: second.patient.userId },
    ];
    const results = await Promise.all(
      references.map(({ id, user }) =>
        acceptWaitlistOffer(db, { id }, user, now),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([
      "BOOKED",
      "UNAVAILABLE",
    ]);
    expect(
      await db.appointment.count({ where: { clinicId: f.clinic.id } }),
    ).toBe(1);
    const winner = results.findIndex(({ status }) => status === "BOOKED");
    expect(
      await acceptWaitlistOffer(
        db,
        { id: references[winner]!.id },
        references[winner]!.user,
        now,
      ),
    ).toEqual(results[winner]);
  });

  it("agrega pagos y conversión en los bordes de la clínica y filtra por consultorio", async () => {
    const f = await fixture("reports");
    const { row, patient } = await f.entry(1);
    const second = await f.entry(2);
    const releaseId = await f.release("report");
    await advanceWaitlistRelease(db, releaseId, now);
    const offer = await db.waitlistOffer.findFirstOrThrow({
      where: { releaseId },
    });
    const accepted = await acceptWaitlistOffer(
      db,
      { id: offer.id },
      patient.userId,
      now,
    );
    if (accepted.status !== "BOOKED")
      throw new Error("No se reservó la cita de prueba");
    const seed = {
      clinicId: f.clinic.id,
      appointmentId: accepted.appointmentId,
      recordedByUserId: f.doctor.userId,
    };
    await db.appointmentPayment.createMany({
      data: [
        {
          ...seed,
          method: "EFECTIVO",
          amountCents: 500,
          paidAt: new Date("2027-01-04T06:00:00Z"),
        },
        {
          ...seed,
          method: "TARJETA",
          amountCents: 700,
          paidAt: new Date("2027-01-05T05:59:59.999Z"),
        },
        {
          ...seed,
          method: "TARJETA",
          amountCents: 800,
          paidAt: new Date("2027-01-05T06:00:00Z"),
        },
        {
          ...seed,
          method: "OTRO",
          amountCents: 900,
          paidAt: now,
          voidedAt: now,
          voidReason: "Anulación de prueba",
          voidedByUserId: f.doctor.userId,
        },
        {
          ...seed,
          method: "TRANSFERENCIA",
          amountCents: 900,
          paidAt: new Date("2027-01-04T05:59:59.999Z"),
        },
      ],
    });
    await db.scheduleException.create({
      data: {
        clinicId: f.clinic.id,
        doctorId: f.doctor.id,
        reason: "PERSONAL",
        startsAt: new Date("2027-01-04T16:00Z"),
        endsAt: new Date("2027-01-04T16:30Z"),
      },
    });
    const bounds = reportBounds("2027-01-04", "2027-01-04", timezone)!;
    const scope = { clinicId: f.clinic.id, doctorIds: [f.doctor.id] };
    const summary = await clinicReport(db, scope, bounds, timezone);
    expect(summary).toMatchObject({
      payments: { EFECTIVO: 500, TARJETA: 700, OTRO: 0, TRANSFERENCIA: 0 },
      availableMinutes: 150,
      reservedMinutes: 30,
      occupancyRate: 0.2,
      offers: 1,
      offersBooked: 1,
      offerConversion: 1,
      joined: 2,
      registrationConversion: 0.5,
    });
    const location = await clinicReport(
      db,
      { ...scope, locationId: f.location.id },
      bounds,
      timezone,
    );
    expect(location).toMatchObject({
      availableMinutes: 150,
      offersBooked: 1,
      registrationConversion: null,
    });
    const absent = await clinicReport(
      db,
      { ...scope, locationId: "otro" },
      bounds,
      timezone,
    );
    expect(absent).toMatchObject({
      availableMinutes: 0,
      reservedMinutes: 0,
      occupancyRate: null,
      offerConversion: null,
    });
    expect(
      await db.waitlistEntry.findUnique({ where: { id: row.id } }),
    ).toMatchObject({ status: "BOOKED" });
    expect(
      await db.waitlistEntry.findUnique({ where: { id: second.row.id } }),
    ).toMatchObject({ status: "ACTIVE" });
    const actor = { id: f.doctor.userId, role: "DOCTOR" } as const;
    expect(
      reportDoctorScope(actor, {
        clinicId: f.clinic.id,
        membershipRole: "DOCTOR",
      }),
    ).toEqual({ clinicId: f.clinic.id, userId: actor.id });
    expect(
      reportDoctorScope(actor, {
        clinicId: f.clinic.id,
        membershipRole: "ADMIN",
      }),
    ).toEqual({ clinicId: f.clinic.id });
    expect(
      reportDoctorScope(actor, {
        clinicId: f.clinic.id,
        membershipRole: "RECEPTIONIST",
      }),
    ).toBeNull();
  });
});
