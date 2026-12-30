import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { Role } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
  Object.assign(process.env, {
    APP_URL: "http://localhost:3000",
    DEMO_MODE: "false",
    SENT_ENABLED: "true",
    SENT_SANDBOX: "false",
    SENT_BOOKING_RECEIVED_TEMPLATE: "received",
    SENT_APPOINTMENT_CONFIRMATION_TEMPLATE: "confirmed",
  });
  return {
    session: null as null | {
      user: { id: string; role: Role };
      expires: string;
    },
  };
});
vi.mock("server-only", () => ({}));
vi.mock("~/server/auth", () => ({ auth: async () => state.session }));

import { createCaller } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";
import { db } from "~/server/db";
import { linkDoctorPatient } from "~/server/domain/patients/relationship";

const enabled = !!process.env.DOPILOT_FLOW_TEST_DATABASE_URL;
const run = randomUUID().slice(0, 8);
const date = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);

async function caller(user?: { id: string; role: Role }) {
  state.session = user ? { user, expires: "2099-01-01" } : null;
  return createCaller(
    await createTRPCContext({
      headers: new Headers({
        host: "localhost:3000",
        origin: "http://localhost:3000",
      }),
    }),
  );
}

async function practice(key: string, verified = true) {
  const clinic = await db.clinic.create({
    data: {
      name: `Clínica ${key}`,
      slug: `${run}-${key}`,
      timezone: "America/Mexico_City",
      locations: { create: { name: "Sede", address: "Calle 1 #100" } },
    },
  });
  const user = await db.user.create({
    data: {
      name: `Dra ${key}`,
      email: `${run}-${key}@doctor.mx`,
      password: "x",
      role: "DOCTOR",
      clinicMemberships: { create: { clinicId: clinic.id, role: "OWNER" } },
      doctor: {
        create: {
          clinicId: clinic.id,
          specialty: "General",
          license: `${run}-${key}`,
          phone: "6141112233",
          licenseVerificationStatus: verified ? "VERIFIED" : "PENDING",
          schedules: {
            create: Array.from({ length: 7 }, (_, dayOfWeek) => ({
              dayOfWeek,
              startTime: "09:00",
              endTime: "17:00",
              clinicId: clinic.id,
            })),
          },
        },
      },
    },
    include: { doctor: true },
  });
  const doctorId = user.doctor!.id;
  const service = await db.service.create({
    data: {
      doctorId,
      clinicId: clinic.id,
      name: "Consulta",
      description: "General",
      price: 500,
      priceCents: 50_000,
      duration: 30,
    },
  });
  return {
    clinicId: clinic.id,
    doctorId,
    serviceId: service.id,
    actor: { id: user.id, role: "DOCTOR" as const },
  };
}
type Practice = Awaited<ReturnType<typeof practice>>;

async function account(key: string, phone = "6145550000") {
  const user = await db.user.create({
    data: {
      name: `Paciente ${key}`,
      email: `${run}-${key}@paciente.mx`,
      password: "x",
      role: "PATIENT",
      patient: { create: { phone } },
    },
    include: { patient: true },
  });
  return {
    actor: { id: user.id, role: "PATIENT" as const },
    patientId: user.patient!.id,
  };
}

const slot = (target: Practice, time: string) => ({
  doctorId: target.doctorId,
  serviceId: target.serviceId,
  date,
  time,
});
/** A new number each time: the daily message quota outlives one test run. */
const testPhone = () =>
  `+52614${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
const guestPhone = testPhone();
const guest = {
  name: "José Pérez",
  phone: guestPhone.slice(3),
  email: "Jose@Correo.mx",
  contactConsent: true,
  intake: { symptoms: "Dolor de cabeza" },
};
const patientOf = async (appointmentId: string) =>
  db.appointment.findUniqueOrThrow({
    where: { id: appointmentId },
    include: { patient: { include: { user: true, doctorPatients: true } } },
  });

describe.skipIf(!enabled)("reservas en PostgreSQL", () => {
  let one: Practice;
  let two: Practice;
  let pending: Practice;
  beforeAll(async () => {
    one = await practice("uno");
    two = await practice("dos");
    pending = await practice("pendiente", false);
  });
  afterAll(() => db.$disconnect());

  it("exige contacto y consentimiento a quien no tiene cuenta", async () => {
    const visitor = await caller();
    const { email: _email, ...withoutEmail } = guest;
    const booking = slot(one, "09:00");
    expect(
      await visitor.guestBooking.publicCreate({ ...withoutEmail, ...booking }),
    ).toMatchObject({ status: 400, error: "CONTACT_REQUIRED" });
    expect(
      await visitor.guestBooking.publicCreate({
        ...guest,
        ...booking,
        contactConsent: false,
      }),
    ).toMatchObject({ status: 400, error: "CONSENT_REQUIRED" });
  });

  it("agendar de nuevo no reactiva los avisos que la persona dio de baja", async () => {
    const target = await practice("baja");
    const visitor = await caller();
    const first = await visitor.guestBooking.publicCreate({
      ...guest,
      ...slot(target, "09:00"),
    });
    const { patientId } = await patientOf(first.result!.id);
    await db.patientMessageConsent.updateMany({
      where: { patientId },
      data: { revokedAt: new Date() },
    });
    const active = (id: string) =>
      db.patientMessageConsent.count({
        where: { patientId: id, revokedAt: null },
      });
    const second = await visitor.guestBooking.publicCreate({
      ...guest,
      ...slot(target, "10:00"),
    });
    expect(second).toMatchObject({ result: { messageQueued: false } });
    expect((await patientOf(second.result!.id)).patientId).toBe(patientId);
    expect(await active(patientId)).toBe(0);

    const owner = await account("baja");
    await db.doctorPatient.create({
      data: {
        doctorId: target.doctorId,
        clinicId: target.clinicId,
        patientId: owner.patientId,
      },
    });
    await db.patientMessageConsent.create({
      data: {
        patientId: owner.patientId,
        clinicId: target.clinicId,
        channel: "WHATSAPP",
        purpose: "APPOINTMENT_CONFIRMATION",
        consentedAt: new Date(),
        revokedAt: new Date(),
      },
    });
    const staff = await caller(target.actor);
    expect(
      await staff.guestBooking.staffCreate({
        ...slot(target, "11:00"),
        name: "Paciente baja",
        phone: "6145550000",
        contactConsent: true,
        existingPatientId: owner.patientId,
      }),
    ).toMatchObject({ result: { messageQueued: false } });
    expect(
      await db.patientMessageConsent.findFirst({
        where: {
          patientId: owner.patientId,
          purpose: "APPOINTMENT_CONFIRMATION",
        },
      }),
    ).toMatchObject({ revokedAt: expect.any(Date) });
  });

  it("guarda el correo en la ficha, avisa una vez y no crea un paciente del doctor", async () => {
    const visitor = await caller();
    const response = await visitor.guestBooking.publicCreate({
      ...guest,
      ...slot(one, "09:00"),
    });
    expect(response).toMatchObject({
      status: 201,
      result: { messageQueued: true },
    });
    const appointmentId = response.result!.id;
    const { patient } = await patientOf(appointmentId);
    expect(patient).toMatchObject({
      contactEmail: "jose@correo.mx",
      phone: guestPhone,
      user: { email: null, isGuest: true },
      doctorPatients: [],
    });
    const messages = await db.messageOutbox.findMany({
      where: { correlationId: appointmentId },
    });
    expect(messages).toMatchObject([
      {
        template: "received",
        idempotencyKey: `booking-received:${appointmentId}`,
      },
    ]);

    // The confirmation by the doctor is still a separate message.
    const doctor = await caller(one.actor);
    await doctor.appointments.updateStatus({
      id: appointmentId,
      status: "CONFIRMED",
    });
    expect(
      await db.messageOutbox.count({
        where: { correlationId: appointmentId, template: "confirmed" },
      }),
    ).toBe(1);
  });

  it("limita los avisos diarios a un mismo teléfono sin impedir las reservas", async () => {
    const visitor = await caller();
    const third = await practice("tope");
    const phone = testPhone();
    const queued: (boolean | undefined)[] = [];
    for (let index = 0; index < 7; index++) {
      const response = await visitor.guestBooking.publicCreate({
        ...guest,
        // El formato distinto no abre otro cupo.
        phone: index % 2 ? phone : phone.slice(3),
        ...slot(third, `${9 + index}:00`.padStart(5, "0")),
      });
      queued.push(response.result?.messageQueued);
    }
    expect(queued).toEqual([true, true, true, true, true, false, false]);
  });

  it("reutiliza la ficha sólo en el mismo consultorio y con los tres datos", async () => {
    const visitor = await caller();
    const book = async (target: Practice, time: string, extra = {}) =>
      (
        await patientOf(
          (
            await visitor.guestBooking.publicCreate({
              ...guest,
              ...slot(target, time),
              ...extra,
            })
          ).result!.id,
        )
      ).patientId;
    const first = await book(one, "10:00");
    expect(await book(one, "10:30", { name: "  jose  PEREZ " })).toBe(first);
    expect(await book(one, "11:00", { name: "Ana Pérez" })).not.toBe(first);
    expect(await book(one, "11:30", { email: "otro@correo.mx" })).not.toBe(
      first,
    );
    expect(await book(two, "10:00")).not.toBe(first);
  });

  it("no toca una ficha con cuenta vinculada desde una reserva sin sesión", async () => {
    const visitor = await caller();
    const contact = { ...guest, email: "vinculada@correo.mx" };
    const first = await patientOf(
      (
        await visitor.guestBooking.publicCreate({
          ...contact,
          ...slot(two, "11:00"),
        })
      ).result!.id,
    );
    const owner = await account("vinculada");
    await db.patientAccountLink.create({
      data: { patientId: first.patientId, userId: owner.actor.id },
    });
    const second = await patientOf(
      (
        await visitor.guestBooking.publicCreate({
          ...contact,
          ...slot(two, "11:30"),
        })
      ).result!.id,
    );
    expect(second.patientId).not.toBe(first.patientId);
  });

  it("con sesión usa la ficha de cada consultorio y su teléfono", async () => {
    const visitor = await caller();
    const linked = await patientOf(
      (
        await visitor.guestBooking.publicCreate({
          ...guest,
          email: "sesion@correo.mx",
          ...slot(two, "12:00"),
        })
      ).result!.id,
    );
    const owner = await account("sesion");
    await db.patientAccountLink.create({
      data: { patientId: linked.patientId, userId: owner.actor.id },
    });
    const patient = await caller(owner.actor);
    expect(
      (await patient.guestBooking.bookingContact({ doctorId: two.doctorId }))
        .result,
    ).toEqual({ name: "José Pérez", phone: guestPhone });
    const book = async (target: Practice, time: string) =>
      (
        await patientOf(
          (
            await patient.guestBooking.publicCreate({
              ...slot(target, time),
              phone: "6140000000",
              intake: guest.intake,
            })
          ).result!.id,
        )
      ).patientId;
    expect(await book(two, "12:30")).toBe(linked.patientId);
    expect(await book(one, "12:30")).toBe(owner.patientId);

    // The ficha that the doctor treats wins over any other of the same clinic.
    await db.$transaction((tx) =>
      linkDoctorPatient(tx, {
        doctorId: two.doctorId,
        clinicId: two.clinicId,
        patientId: owner.patientId,
        addedByUserId: two.actor.id,
      }),
    );
    expect(await book(two, "13:00")).toBe(owner.patientId);
  });

  it("un doctor sin verificar sólo es visible y reservable para sus pacientes", async () => {
    const own = await account("propio");
    const stranger = await account("ajeno");
    await db.$transaction((tx) =>
      linkDoctorPatient(tx, {
        doctorId: pending.doctorId,
        clinicId: pending.clinicId,
        patientId: own.patientId,
        addedByUserId: pending.actor.id,
      }),
    );
    await db.doctorBookingSettings.create({
      data: {
        doctorId: pending.doctorId,
        clinicId: pending.clinicId,
        publicBookingEnabled: false,
      },
    });
    const range = {
      doctorId: pending.doctorId,
      serviceId: pending.serviceId,
      startDate: date,
      endDate: date,
    };
    for (const actor of [undefined, stranger.actor]) {
      const outsider = await caller(actor);
      expect(
        (await outsider.doctor.getById({ id: pending.doctorId })).status,
      ).toBe(404);
      expect(
        (
          await outsider.services.publicGetByDoctor({
            doctorId: pending.doctorId,
          })
        ).result,
      ).toEqual([]);
      expect((await outsider.schedule.getAvailableSlots(range)).status).toBe(
        404,
      );
      expect(
        (
          await outsider.guestBooking.publicCreate({
            ...guest,
            ...slot(pending, "09:00"),
          })
        ).status,
      ).toBe(404);
    }
    const patient = await caller(own.actor);
    expect(
      (await patient.doctor.getById({ id: pending.doctorId })).status,
    ).toBe(200);
    expect(
      (await patient.services.publicGetByDoctor({ doctorId: pending.doctorId }))
        .result,
    ).toHaveLength(1);
    expect(
      (await patient.schedule.getAvailableSlots(range)).result?.length,
    ).toBeGreaterThan(0);
    expect(
      await patient.guestBooking.publicCreate({
        ...slot(pending, "09:00"),
        intake: guest.intake,
      }),
    ).toMatchObject({ status: 201, result: { messageQueued: false } });
    const listed = (await patient.doctor.getAll()).result!.map(({ id }) => id);
    expect(listed).toContain(one.doctorId);
    expect(listed).not.toContain(pending.doctorId);
  });

  it("recepción lista sus contactos, avisa duplicados y vincula al paciente", async () => {
    const target = await practice("agenda");
    const other = await practice("ajena");
    const doctor = await caller(target.actor);
    const phone = testPhone();
    const contact = {
      name: "Laura Ruiz",
      phone: phone.slice(3),
      email: "laura@correo.mx",
      contactConsent: true,
    };
    const created = await doctor.guestBooking.staffCreate({
      ...contact,
      ...slot(target, "09:00"),
    });
    expect(created).toMatchObject({
      status: 201,
      result: { messageQueued: true },
    });
    const { patientId, patient } = await patientOf(created.result!.id);
    expect(patient.doctorPatients).toMatchObject([
      { doctorId: target.doctorId, addedByUserId: target.actor.id },
    ]);
    expect((await doctor.guestBooking.contacts({})).result).toEqual([
      {
        id: patientId,
        phone,
        contactEmail: "laura@correo.mx",
        isPatient: true,
        user: { name: "Laura Ruiz", email: null },
      },
    ]);
    const again = { ...contact, name: "Hijo", ...slot(target, "09:30") };
    expect(await doctor.guestBooking.staffCreate(again)).toMatchObject({
      status: 409,
      error: "POSSIBLE_DUPLICATE",
    });
    expect(
      (
        await doctor.guestBooking.staffCreate({
          ...again,
          allowDuplicate: true,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await doctor.guestBooking.staffCreate({
          ...contact,
          ...slot(target, "10:00"),
          existingPatientId: patientId,
        })
      ).status,
    ).toBe(201);

    // Another clinic learns nothing about that phone and cannot use the id.
    const outsider = await caller(other.actor);
    expect(
      (await outsider.guestBooking.contacts({ search: "Laura" })).result,
    ).toEqual([]);
    expect(
      (
        await outsider.guestBooking.staffCreate({
          ...contact,
          ...slot(other, "09:00"),
          existingPatientId: patientId,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await outsider.guestBooking.staffCreate({
          ...contact,
          ...slot(other, "09:00"),
        })
      ).status,
    ).toBe(201);
  });

  it("agenda a un paciente dado de alta que aún no tiene citas", async () => {
    const added = await account("alta");
    await db.$transaction((tx) =>
      linkDoctorPatient(tx, {
        doctorId: one.doctorId,
        clinicId: one.clinicId,
        patientId: added.patientId,
        addedByUserId: one.actor.id,
      }),
    );
    const doctor = await caller(one.actor);
    expect(
      (await doctor.guestBooking.contacts({ search: "Paciente alta" })).result,
    ).toMatchObject([{ id: added.patientId, isPatient: true }]);
    expect(
      (
        await doctor.guestBooking.staffCreate({
          name: "Paciente alta",
          phone: "6145550000",
          ...slot(one, "14:00"),
          existingPatientId: added.patientId,
        })
      ).status,
    ).toBe(201);
  });

  it("indica qué falta para tener horarios", async () => {
    const target = await practice("configuracion");
    const setup = async () =>
      (await (await caller(target.actor)).guestBooking.staffContext()).result
        ?.setup;
    expect(await setup()).toEqual({
      hasLocation: true,
      hasService: true,
      hasSchedule: true,
    });
    await db.clinicLocation.updateMany({
      where: { clinicId: target.clinicId },
      data: { isActive: false },
    });
    await db.service.update({
      where: { id: target.serviceId },
      data: { isActive: false },
    });
    expect(await setup()).toEqual({
      hasLocation: false,
      hasService: false,
      hasSchedule: true,
    });
  });
});
