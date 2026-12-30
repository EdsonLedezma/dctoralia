import "dotenv/config";
import { randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const state = vi.hoisted(() => ({
  session: null as null | {
    user: { id: string; role: string };
    expires: string;
  },
  env: { APP_URL: "https://app.prueba.mx" } as Record<string, string>,
}));
vi.mock("server-only", () => ({}));
vi.mock("~/server/auth", () => ({ auth: async () => state.session }));
vi.mock("~/env", async (importOriginal) => {
  const { env } = await importOriginal<{ env: Record<string, unknown> }>();
  return {
    env: new Proxy(
      {},
      {
        get: (_, key: string) => (key in state.env ? state.env[key] : env[key]),
      },
    ),
  };
});

const appOnly = state.env;
const sentReady = {
  ...appOnly,
  SENT_ENABLED: "true",
  SENT_SANDBOX: "false",
  DEMO_MODE: "false",
  SENT_PORTAL_INVITATION_TEMPLATE: "invitacion",
};
const testDbUrl = process.env.DOPILOT_FLOW_TEST_DATABASE_URL;
const alta = { contactConsent: false, sendInvitation: false };
const sinDatos = {
  version: 0,
  bloodType: null,
  allergies: [] as string[],
  medications: [],
  chronicDiseases: [],
  surgeries: [],
  immunizations: [],
  notes: null,
};
let phoneCounter = Math.floor(Math.random() * 8_000_000) + 1_000_000;
const newPhone = () => `+52614${String(phoneCounter++)}`;

describe.skipIf(!testDbUrl)("pacientes del doctor en PostgreSQL", () => {
  let db: typeof import("~/server/db").db;
  let createCaller: typeof import("~/server/api/root").createCaller;
  let createTRPCContext: typeof import("~/server/api/trpc").createTRPCContext;

  beforeAll(async () => {
    if (testDbUrl?.startsWith("postgres"))
      process.env.POSTGRES_PRISMA_URL = testDbUrl;
    ({ db } = await import("~/server/db"));
    ({ createCaller } = await import("~/server/api/root"));
    ({ createTRPCContext } = await import("~/server/api/trpc"));
  }, 60_000);
  afterAll(() => db.$disconnect());
  beforeEach(() => {
    state.env = appOnly;
  });
  /** Moves past invitations back, so the wait between two of them is over. */
  const passTime = (patientId: string, ms = 61_000) =>
    db.patientPortalInvitation.updateMany({
      where: { patientId },
      data: { createdAt: new Date(Date.now() - ms) },
    });

  async function as(id: string, role: "DOCTOR" | "PATIENT" | "ADMIN") {
    state.session = { user: { id, role }, expires: "2099-01-01" };
    return createCaller(await createTRPCContext({ headers: new Headers() }));
  }

  async function newDoctor(clinicId?: string) {
    const id = randomUUID();
    const user = await db.user.create({
      data: {
        name: `Dr. ${id.slice(0, 6)}`,
        email: `${id}@doctor.mx`,
        role: "DOCTOR",
        doctor: {
          create: {
            specialty: "General",
            license: id,
            phone: "6141112233",
            clinicId,
          },
        },
      },
      include: { doctor: true },
    });
    const role = clinicId ? "DOCTOR" : "OWNER";
    if (!clinicId) {
      const clinic = await db.clinic.create({
        data: {
          name: `Consultorio ${id}`,
          slug: id,
          subscription: { create: { status: "ACTIVE" } },
        },
      });
      clinicId = clinic.id;
      await db.doctor.update({
        where: { id: user.doctor!.id },
        data: { clinicId },
      });
    }
    await db.clinicMember.create({
      data: { clinicId, userId: user.id, role },
    });
    return { userId: user.id, doctorId: user.doctor!.id, clinicId };
  }
  type Doctor = Awaited<ReturnType<typeof newDoctor>>;

  async function receptionistOf(doctor: Doctor) {
    const user = await db.user.create({
      data: { name: "Recepción", role: "DOCTOR" },
    });
    await db.clinicMember.create({
      data: {
        clinicId: doctor.clinicId,
        userId: user.id,
        role: "RECEPTIONIST",
      },
    });
    await db.doctorBookingSettings.upsert({
      where: { doctorId: doctor.doctorId },
      create: {
        doctorId: doctor.doctorId,
        clinicId: doctor.clinicId,
        agendaAdminEnabled: true,
      },
      update: { agendaAdminEnabled: true },
    });
    await db.agendaAdministrator.create({
      data: {
        userId: user.id,
        clinicId: doctor.clinicId,
        doctorId: doctor.doctorId,
      },
    });
    return user.id;
  }

  async function withAgenda(doctor: Doctor) {
    const caller = await as(doctor.userId, "DOCTOR");
    await caller.workspace.locations.create({
      name: "Sede",
      address: "Calle 1 #100",
    });
    const service = await caller.services.create({
      name: "Consulta",
      description: "General",
      price: 500,
      duration: 30,
    });
    for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek++)
      await caller.schedule.create({
        dayOfWeek,
        startTime: "09:00",
        endTime: "17:00",
      });
    const day = new Date(Date.now() + 3 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    return {
      serviceId: service.result!.id,
      date: new Date(`${day}T12:00:00Z`),
      reason: "Revisión",
    };
  }

  /** Someone who booked but is not yet the doctor's patient. */
  async function contactOf(doctor: Doctor, phone = newPhone()) {
    const service = await db.service.create({
      data: {
        doctorId: doctor.doctorId,
        clinicId: doctor.clinicId,
        name: "Consulta",
        description: "General",
        price: 500,
        priceCents: 50_000,
        duration: 30,
      },
    });
    const patient = await db.patient.create({
      data: {
        phone,
        clinic: { connect: { id: doctor.clinicId } },
        user: { create: { name: "Contacto", isGuest: true, phone } },
      },
    });
    await db.appointment.create({
      data: {
        doctorId: doctor.doctorId,
        clinicId: doctor.clinicId,
        patientId: patient.id,
        serviceId: service.id,
        date: new Date("2027-03-01"),
        time: "10:00",
        duration: 30,
      },
    });
    return patient.id;
  }

  async function register(doctor: Doctor, phone = newPhone()) {
    const caller = await as(doctor.userId, "DOCTOR");
    const response = await caller.patients.register({
      ...alta,
      name: "Paciente Uno",
      phone,
    });
    return response.result!.patientId;
  }

  it("un doctor ajeno no agenda ni lee la ficha con solo conocer su id", async () => {
    const owner = await newDoctor();
    const outsider = await newDoctor();
    const colleague = await newDoctor(owner.clinicId);
    const patientId = await register(owner);
    const visit = await withAgenda(outsider);
    const colleagueVisit = await withAgenda(colleague);
    const ownVisit = await withAgenda(owner);

    let caller = await as(outsider.userId, "DOCTOR");
    expect(
      await caller.appointments.create({ ...visit, patientId, time: "10:00" }),
    ).toMatchObject({ error: "PATIENT_NOT_FOUND", status: 404 });
    expect(await caller.patients.getById({ id: patientId })).toMatchObject({
      status: 404,
    });
    expect(await caller.clinical.patientTimeline({ patientId })).toMatchObject({
      status: 404,
    });
    expect(
      await caller.patients.updateDetails({ patientId, name: "Otro" }),
    ).toMatchObject({ status: 404 });
    expect(await caller.patients.getBasicHistory({ patientId })).toMatchObject({
      status: 404,
    });
    expect(
      await caller.patients.saveBasicHistory({ ...sinDatos, patientId }),
    ).toMatchObject({ status: 404 });

    caller = await as(colleague.userId, "DOCTOR");
    expect(
      await caller.appointments.create({
        ...colleagueVisit,
        patientId,
        time: "10:00",
      }),
    ).toMatchObject({ status: 404 });

    // Reception of a colleague only books people in that colleague's agenda.
    caller = await as(await receptionistOf(colleague), "DOCTOR");
    expect(
      await caller.appointments.create({
        ...colleagueVisit,
        patientId,
        time: "10:00",
      }),
    ).toMatchObject({ status: 404 });
    expect(await db.appointment.count({ where: { patientId } })).toBe(0);

    caller = await as(owner.userId, "DOCTOR");
    expect(
      await caller.appointments.create({
        ...ownVisit,
        patientId,
        time: "10:00",
      }),
    ).toMatchObject({ error: null, status: 201 });
  }, 60_000);

  it("registra una ficha sin contraseña, con consentimiento y enlace", async () => {
    const doctor = await newDoctor();
    const phone = newPhone();
    const caller = await as(doctor.userId, "DOCTOR");
    const input = {
      name: "Ana Ruiz",
      phone: phone.slice(3),
      email: "ANA@prueba.mx",
      contactConsent: true,
      sendInvitation: true,
    };
    const response = await caller.patients.register(input);
    expect(response.result?.invitation).toMatchObject({
      status: "LINK",
      phone,
      url: expect.stringMatching(/^https:\/\/app\.prueba\.mx\/activar\?token=/),
    });
    const patientId = response.result!.patientId;
    const patient = await db.patient.findUniqueOrThrow({
      where: { id: patientId },
      include: {
        user: true,
        doctorPatients: true,
        clinicMemberships: true,
        patientMessageConsents: true,
      },
    });
    expect(patient).toMatchObject({
      phone,
      contactEmail: "ana@prueba.mx",
      user: { isGuest: true, email: null, password: null, role: "PATIENT" },
      doctorPatients: [
        { doctorId: doctor.doctorId, clinicId: doctor.clinicId },
      ],
      clinicMemberships: [{ clinicId: doctor.clinicId }],
    });
    expect(
      patient.patientMessageConsents.map(({ purpose }) => purpose).sort(),
    ).toEqual([
      "APPOINTMENT_CONFIRMATION",
      "APPOINTMENT_REMINDER",
      "PORTAL_INVITATION",
    ]);

    expect(await caller.patients.register(input)).toMatchObject({
      error: "POSSIBLE_DUPLICATE",
      status: 409,
    });
    expect(
      await caller.patients.register({ ...input, allowDuplicate: true }),
    ).toMatchObject({ error: null });

    // Another clinic is never told that this phone or email exists.
    const other = await newDoctor();
    expect(
      await (await as(other.userId, "DOCTOR")).patients.register(input),
    ).toMatchObject({ error: null });
  }, 60_000);

  it("dos envíos simultáneos crean una sola ficha", async () => {
    const doctor = await newDoctor();
    const caller = await as(doctor.userId, "DOCTOR");
    const input = { ...alta, name: "Ana Ruiz", phone: newPhone() };
    const responses = await Promise.all([
      caller.patients.register(input),
      caller.patients.register(input),
    ]);
    expect(responses.map(({ error }) => error).sort()).toEqual([
      "POSSIBLE_DUPLICATE",
      null,
    ]);
  });

  it("el alta con contraseña ya no está disponible para doctores", async () => {
    const doctor = await newDoctor();
    const caller = await as(doctor.userId, "DOCTOR");
    expect(
      await caller.users.create({
        name: "Paciente",
        email: `${randomUUID()}@prueba.mx`,
        password: "Secreto123",
        role: "PATIENT",
      }),
    ).toMatchObject({ status: 403 });
    expect(
      await caller.patients.create({ userId: doctor.userId, phone: "1" }),
    ).toMatchObject({ status: 403 });
  });

  it("convierte e invita solo a personas de la agenda de ese doctor", async () => {
    const doctor = await newDoctor();
    const outsider = await newDoctor();
    const patientId = await contactOf(doctor);

    let caller = await as(outsider.userId, "DOCTOR");
    expect(
      await caller.patients.adopt({ patientId, sendInvitation: true }),
    ).toMatchObject({ status: 404 });
    expect(await caller.patients.invite({ patientId })).toMatchObject({
      status: 404,
    });
    expect(
      await caller.patients.adopt({
        patientId,
        sendInvitation: true,
        doctorId: doctor.doctorId,
      }),
    ).toMatchObject({ status: 403 });

    caller = await as(await receptionistOf(doctor), "DOCTOR");
    expect(await caller.patients.invite({ patientId })).toMatchObject({
      status: 404,
    });
    expect((await caller.appointments.listMine()).result?.[0]).toMatchObject({
      patientStatus: { isPatient: false, portalActive: false, invited: false },
    });
    expect(
      await caller.patients.adopt({ patientId, sendInvitation: true }),
    ).toMatchObject({
      result: { invitation: { status: "DOCTOR_MUST_SHARE" } },
    });
    expect(
      await db.patientPortalInvitation.count({ where: { patientId } }),
    ).toBe(0);
    expect(
      await (await as(doctor.userId, "DOCTOR")).patients.invite({ patientId }),
    ).toMatchObject({ result: { invitation: { status: "LINK" } } });
    expect((await caller.appointments.listMine()).result?.[0]).toMatchObject({
      patientStatus: { isPatient: true, portalActive: false, invited: true },
    });

    caller = await as(doctor.userId, "DOCTOR");
    expect((await caller.doctor.getMyPatients({})).result).toMatchObject([
      { id: patientId, isPatient: true, portalActive: false, invited: true },
    ]);
  }, 60_000);

  it("recepción registra pacientes pero no abre ni edita el expediente", async () => {
    const doctor = await newDoctor();
    const caller = await as(await receptionistOf(doctor), "DOCTOR");
    const created = await caller.patients.register({
      ...alta,
      name: "Paciente Dos",
      phone: newPhone(),
    });
    const patientId = created.result!.patientId;
    for (const response of [
      await caller.patients.updateDetails({ patientId, address: "x" }),
      await caller.patients.getBasicHistory({ patientId }),
      await caller.patients.saveBasicHistory({
        ...sinDatos,
        patientId,
        allergies: ["Polen"],
      }),
    ])
      expect(response).toMatchObject({ status: 403 });
    expect(await db.doctorPatientHistory.count({ where: { patientId } })).toBe(
      0,
    );
  }, 60_000);

  it("editar datos no cambia el acceso de una cuenta activa", async () => {
    const doctor = await newDoctor();
    const patientId = await register(doctor);
    const caller = await as(doctor.userId, "DOCTOR");
    const guestPhone = newPhone();
    expect(
      await caller.patients.updateDetails({
        patientId,
        name: "Nombre Corregido",
        phone: guestPhone,
        contactEmail: "contacto@prueba.mx",
      }),
    ).toMatchObject({ error: null });
    const read = () =>
      db.patient.findUniqueOrThrow({
        where: { id: patientId },
        include: { user: true },
      });
    expect(await read()).toMatchObject({
      phone: guestPhone,
      contactEmail: "contacto@prueba.mx",
      user: { name: "Nombre Corregido", phone: guestPhone, email: null },
    });

    const { userId } = await read();
    await db.user.update({ where: { id: userId }, data: { isGuest: false } });
    expect(
      await caller.patients.updateDetails({ patientId, phone: newPhone() }),
    ).toMatchObject({ error: "MANAGED_BY_PATIENT", status: 403 });
    expect(await read()).toMatchObject({
      phone: guestPhone,
      user: { phone: guestPhone },
    });
    expect(
      await caller.patients.updateDetails({ patientId, name: "Otro" }),
    ).toMatchObject({ error: "MANAGED_BY_PATIENT" });
    expect((await read()).user.name).toBe("Nombre Corregido");
  }, 60_000);

  it("todos sus doctores ven el perfil del paciente y cada uno solo sus datos", async () => {
    const first = await newDoctor();
    const second = await newDoctor();
    const colleague = await newDoctor(first.clinicId);
    // The first ficha became the account; the second one is linked to it.
    const firstFicha = await register(first);
    const secondFicha = await register(second);
    const { userId } = await db.patient.findUniqueOrThrow({
      where: { id: firstFicha },
    });
    await db.user.update({ where: { id: userId }, data: { isGuest: false } });
    await db.patientAccountLink.createMany({
      data: [firstFicha, secondFicha].map((patientId) => ({
        patientId,
        userId,
      })),
    });
    const patient = await as(userId, "PATIENT");
    const saved = await patient.patients.upsertMedicalHistory({
      patientId: firstFicha,
      allergies: ["Penicilina"],
      lastUpdated: null,
    });
    expect(saved).toMatchObject({ error: null });
    expect(
      await patient.patients.upsertMedicalHistory({
        patientId: firstFicha,
        lastUpdated: null,
      }),
    ).toMatchObject({ error: "CONFLICT" });

    const one = await as(first.userId, "DOCTOR");
    const two = await as(second.userId, "DOCTOR");
    for (const [caller, patientId] of [
      [one, firstFicha],
      [two, secondFicha],
    ] as const) {
      const visible = { allergies: ["Penicilina"] };
      expect(
        await caller.patients.getBasicHistory({ patientId }),
      ).toMatchObject({
        result: { patientProfile: visible, hidden: false, own: null },
      });
      expect(
        (await caller.doctor.getPatientHistory({ patientId })).result
          ?.medicalHistory,
      ).toMatchObject(visible);
      expect(
        (await caller.clinical.patientTimeline({ patientId })).result?.patient
          .medicalHistory,
      ).toMatchObject(visible);
    }

    const own = { ...sinDatos, patientId: firstFicha };
    expect(
      await one.patients.saveBasicHistory({
        ...own,
        allergies: ["Látex", " látex ", ""],
      }),
    ).toMatchObject({ error: null });
    await two.patients.saveBasicHistory({
      ...sinDatos,
      patientId: secondFicha,
      notes: "Solo del segundo",
    });
    expect(
      await one.patients.getBasicHistory({ patientId: firstFicha }),
    ).toMatchObject({
      result: {
        patientProfile: { allergies: ["Penicilina"] },
        own: { allergies: ["Látex"], notes: null, version: 1 },
      },
    });
    expect(
      await two.patients.getBasicHistory({ patientId: secondFicha }),
    ).toMatchObject({
      result: { own: { allergies: [], notes: "Solo del segundo" } },
    });
    expect(await one.patients.saveBasicHistory(own)).toMatchObject({
      error: "CONFLICT",
      status: 409,
    });
    expect(
      await one.patients.saveBasicHistory({ ...own, version: 1 }),
    ).toMatchObject({ error: null });

    const { generateClinicalExport } = await import(
      "~/server/domain/clinical/export"
    );
    const pdf = await generateClinicalExport(
      db,
      { ...second, workspaceRole: "OWNER" },
      secondFicha,
    );
    expect(pdf.bytes).toBeGreaterThan(0);

    // Same clinic, same ficha: a colleague who also treats them has their own data.
    await db.doctorPatient.create({
      data: {
        doctorId: colleague.doctorId,
        clinicId: colleague.clinicId,
        patientId: firstFicha,
      },
    });
    expect(
      await (
        await as(colleague.userId, "DOCTOR")
      ).patients.getBasicHistory({ patientId: firstFicha }),
    ).toMatchObject({
      result: { patientProfile: { allergies: ["Penicilina"] }, own: null },
    });
    expect(
      await db.medicalHistory.findUnique({ where: { patientId: firstFicha } }),
    ).toEqual(saved.result);

    const sharing = async () =>
      new Map(
        (await patient.patients.listMedicalHistorySharing()).result?.map(
          (clinic) => [clinic.id, clinic.isGranted],
        ),
      );
    expect(await sharing()).toEqual(
      new Map([
        [first.clinicId, true],
        [second.clinicId, true],
      ]),
    );
    const setSharing = (granted: boolean) =>
      patient.patients.setMedicalHistorySharing({
        clinicId: second.clinicId,
        granted,
      });
    expect(await setSharing(false)).toMatchObject({ error: null });
    expect((await sharing()).get(second.clinicId)).toBe(false);
    expect(
      await two.patients.getBasicHistory({ patientId: secondFicha }),
    ).toMatchObject({
      result: {
        patientProfile: null,
        hidden: true,
        own: { notes: "Solo del segundo" },
      },
    });
    expect(
      (await two.clinical.patientTimeline({ patientId: secondFicha })).result
        ?.patient.medicalHistory,
    ).toBeNull();
    expect(
      await one.patients.getBasicHistory({ patientId: firstFicha }),
    ).toMatchObject({ result: { hidden: false } });

    // An older refusal on the linked ficha does not outlive a new permission.
    await db.medicalHistoryConsent.create({
      data: {
        patientId: secondFicha,
        clinicId: second.clinicId,
        status: "REVOKED",
        policyVersion: "test",
      },
    });
    await setSharing(true);
    expect(
      await two.patients.getBasicHistory({ patientId: secondFicha }),
    ).toMatchObject({
      result: { patientProfile: { allergies: ["Penicilina"] } },
    });
  }, 60_000);

  it("la respuesta es igual aunque otro consultorio atienda la cuenta", async () => {
    const doctor = await newDoctor();
    const other = await newDoctor();
    const patientId = await register(doctor);
    const { userId } = await db.patient.findUniqueOrThrow({
      where: { id: patientId },
    });
    await db.user.update({ where: { id: userId }, data: { isGuest: false } });
    const caller = await as(doctor.userId, "DOCTOR");
    const observe = async () => ({
      edit: await caller.patients.updateDetails({ patientId, address: "x" }),
      patient: (await caller.clinical.patientTimeline({ patientId })).result
        ?.patient,
    });
    const alone = await observe();
    expect(alone).toMatchObject({
      edit: { error: "MANAGED_BY_PATIENT", status: 403 },
      patient: { detailsManagedByPatient: true },
    });
    await db.clinicPatient.create({
      data: { clinicId: other.clinicId, patientId },
    });
    expect(await observe()).toEqual(alone);
  }, 60_000);

  it("solo el doctor titular recibe el enlace; los demás envían por WhatsApp", async () => {
    const owner = await newDoctor();
    const colleague = await newDoctor(owner.clinicId);
    const receptionId = await receptionistOf(colleague);
    const patientId = await register(colleague);
    const invitations = () =>
      db.patientPortalInvitation.count({ where: { patientId } });
    const { doctorId } = colleague;
    for (const userId of [owner.userId, receptionId]) {
      const caller = await as(userId, "DOCTOR");
      expect(
        await caller.patients.invite({ patientId, doctorId }),
      ).toMatchObject({
        result: { invitation: { status: "DOCTOR_MUST_SHARE" } },
      });
      const created = await caller.patients.register({
        name: "Otra Persona",
        phone: newPhone(),
        contactConsent: true,
        sendInvitation: true,
        doctorId,
      });
      expect(created.result?.invitation).toEqual({
        status: "DOCTOR_MUST_SHARE",
      });
    }
    expect(await invitations()).toBe(0);

    state.env = sentReady;
    const reception = await as(receptionId, "DOCTOR");
    const sent = await reception.patients.invite({
      patientId,
      doctorId,
      contactConsent: true,
    });
    expect(sent.result?.invitation).toEqual({
      status: "QUEUED",
      expiresAt: expect.any(Date),
    });
    expect(await invitations()).toBe(1);
  }, 60_000);

  it("limita las invitaciones por ficha y espera un minuto entre reenvíos", async () => {
    const doctor = await newDoctor();
    const patientId = await register(doctor);
    const caller = await as(doctor.userId, "DOCTOR");
    const invite = async () =>
      (await caller.patients.invite({ patientId })).result?.invitation.status;
    const both = await Promise.all([invite(), invite()]);
    expect(both.sort()).toEqual(["LINK", "TOO_SOON"]);
    for (let sent = 1; sent < 5; sent++) {
      await passTime(patientId);
      expect(await invite()).toBe("LINK");
    }
    await passTime(patientId);
    expect(await invite()).toBe("LIMIT_REACHED");
    // The link already shared keeps working when no new one is issued.
    expect(
      await db.patientPortalInvitation.count({
        where: { patientId, expiresAt: { gt: new Date() } },
      }),
    ).toBe(1);
    await passTime(patientId, 25 * 60 * 60_000);
    expect(await invite()).toBe("LINK");
  }, 60_000);

  it("los avisos se controlan en todas las fichas de la cuenta", async () => {
    const doctor = await newDoctor();
    const patientId = await register(doctor);
    const account = await db.user.create({
      data: { name: "Cuenta", patient: { create: { phone: newPhone() } } },
    });
    await db.patientAccountLink.create({
      data: { patientId, userId: account.id },
    });
    await db.patientMessageConsent.create({
      data: {
        patientId,
        clinicId: doctor.clinicId,
        channel: "WHATSAPP",
        purpose: "APPOINTMENT_REMINDER",
        consentedAt: new Date(),
      },
    });
    const me = await as(account.id, "PATIENT");
    const enabled = async () =>
      (await me.patients.listMessageReminderPreferences()).result
        ?.find((clinic) => clinic.id === doctor.clinicId)
        ?.channels.find(({ channel }) => channel === "WHATSAPP")
        ?.purposes.find(({ purpose }) => purpose === "APPOINTMENT_REMINDER")
        ?.enabled;
    const set = (value: boolean) =>
      me.patients.setMessageReminderPreference({
        clinicId: doctor.clinicId,
        channel: "WHATSAPP",
        purpose: "APPOINTMENT_REMINDER",
        enabled: value,
      });
    const stored = () =>
      db.patientMessageConsent.findFirst({
        where: { patientId, purpose: "APPOINTMENT_REMINDER" },
      });
    expect(await enabled()).toBe(true);
    expect(await set(false)).toMatchObject({ error: null });
    expect(await enabled()).toBe(false);
    expect((await stored())?.revokedAt).toBeInstanceOf(Date);

    // Staff cannot turn it back on.
    await (
      await as(doctor.userId, "DOCTOR")
    ).patients.adopt({
      patientId,
      sendInvitation: false,
      contactConsent: true,
    });
    expect(await enabled()).toBe(false);

    expect(await set(true)).toMatchObject({ error: null });
    expect(await enabled()).toBe(true);
    expect((await stored())?.revokedAt).toBeNull();
    const stranger = await newDoctor();
    expect(
      await me.patients.setMessageReminderPreference({
        clinicId: stranger.clinicId,
        channel: "WHATSAPP",
        purpose: "APPOINTMENT_REMINDER",
        enabled: false,
      }),
    ).toMatchObject({ status: 403 });
  }, 60_000);

  it("importa sin tocar ni revelar cuentas de otros consultorios", async () => {
    const doctor = await newDoctor();
    const taken = `${randomUUID()}@prueba.mx`;
    await db.user.create({ data: { name: "Ajena", email: taken } });
    const phone = newPhone();
    const caller = await as(doctor.userId, "DOCTOR");
    const file = {
      clinicId: doctor.clinicId,
      csv: `nombre,telefono,correo\nAna,${phone},${taken}\nBruno,,b-${taken}`,
    };
    const preview = await caller.patientsImport.preview(file);
    expect(preview.map(({ errors }) => errors)).toEqual([[], []]);
    expect(
      await caller.patientsImport.commit({
        ...file,
        approvedRows: [2, 3],
        contactConsent: true,
      }),
    ).toEqual({ imported: 2, skipped: [] });
    const imported = await db.patient.findMany({
      where: { doctorPatients: { some: { doctorId: doctor.doctorId } } },
      include: { user: true, patientMessageConsents: true },
      orderBy: { user: { name: "asc" } },
    });
    expect(imported).toMatchObject([
      { phone, contactEmail: taken, user: { name: "Ana", email: null } },
      { phone: "", contactEmail: `b-${taken}`, user: { email: null } },
    ]);
    expect(imported.map((item) => item.patientMessageConsents.length)).toEqual([
      3, 0,
    ]);
    expect(
      await db.patientPortalInvitation.count({
        where: { doctorId: doctor.doctorId },
      }),
    ).toBe(0);
  }, 60_000);
});
