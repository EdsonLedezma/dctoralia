import "dotenv/config";
import { randomUUID } from "node:crypto";
import { hash, verify } from "argon2";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  session: null as null | {
    user: { id: string; role: string };
    expires: string;
  },
  env: {} as Record<string, string | undefined>,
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

const testDbUrl = process.env.DOPILOT_FLOW_TEST_DATABASE_URL;
const day = 24 * 60 * 60_000;

describe.skipIf(!testDbUrl)("acceso del paciente en PostgreSQL", () => {
  let db: typeof import("~/server/db").db;
  let createCaller: typeof import("~/server/api/root").createCaller;
  let createTRPCContext: typeof import("~/server/api/trpc").createTRPCContext;
  let token: typeof import("~/server/domain/patient-portal/token");

  beforeAll(async () => {
    if (testDbUrl?.startsWith("postgres"))
      process.env.POSTGRES_PRISMA_URL = testDbUrl;
    ({ db } = await import("~/server/db"));
    ({ createCaller } = await import("~/server/api/root"));
    ({ createTRPCContext } = await import("~/server/api/trpc"));
    token = await import("~/server/domain/patient-portal/token");
  }, 60_000);
  afterAll(() => db.$disconnect());

  async function as(userId: string | null, role = "PATIENT") {
    state.session = userId
      ? { user: { id: userId, role }, expires: "2099-01-01" }
      : null;
    return createCaller(await createTRPCContext({ headers: new Headers() }));
  }
  /**
   * Other test files write to the same database at once, and PostgreSQL may
   * abort any serializable transaction. Repeat setup steps until they settle.
   */
  async function settled<T extends { result: unknown }>(
    action: () => Promise<T>,
  ): Promise<T> {
    let response = await action();
    for (let retry = 0; retry < 8 && response.result === null; retry++) {
      await new Promise((resolve) => setTimeout(resolve, 25 * (retry + 1)));
      response = await action();
    }
    return response;
  }
  const email = () => `${randomUUID()}@prueba.mx`;

  async function clinicWithDoctor(verified = false) {
    const id = randomUUID();
    const user = await db.user.create({
      data: {
        name: `Dra. ${id.slice(0, 6)}`,
        email: `${id}@doctor.mx`,
        password: "x",
        role: "DOCTOR",
        doctor: {
          create: {
            specialty: "Medicina general",
            license: id,
            phone: "+525511112222",
            licenseVerificationStatus: verified ? "VERIFIED" : "PENDING",
          },
        },
      },
      include: { doctor: true },
    });
    const caller = await as(user.id, "DOCTOR");
    const workspace = await settled(() =>
      caller.workspace.create({ name: `C ${id}` }),
    );
    return {
      userId: user.id,
      name: user.name,
      doctorId: user.doctor!.id,
      clinicId: workspace.result!.clinicId,
    };
  }
  type Clinic = Awaited<ReturnType<typeof clinicWithDoctor>>;

  async function ficha(
    clinic: Clinic,
    data: { userEmail?: string; contactEmail?: string } = {},
  ) {
    const patient = await db.patient.create({
      data: {
        phone: "+525533334444",
        contactEmail: data.contactEmail,
        user: {
          create: {
            name: "Paciente Prueba",
            role: "PATIENT",
            isGuest: true,
            email: data.userEmail,
          },
        },
        clinicMemberships: { create: { clinicId: clinic.clinicId } },
        doctorPatients: {
          create: { clinicId: clinic.clinicId, doctorId: clinic.doctorId },
        },
      },
    });
    return { id: patient.id, userId: patient.userId };
  }
  async function invite(clinic: Clinic, patientId: string) {
    const value = token.newPortalToken();
    await db.patientPortalInvitation.create({
      data: {
        patientId,
        doctorId: clinic.doctorId,
        clinicId: clinic.clinicId,
        recipientPhone: "+525599998888",
        tokenHash: token.portalTokenHash(value),
        expiresAt: new Date(Date.now() + day),
      },
    });
    return value;
  }
  async function account(password = "Corta123") {
    const address = email();
    const user = await db.user.create({
      data: {
        name: "Cuenta Activa",
        email: address,
        password: await hash(password),
        role: "PATIENT",
        patient: { create: { phone: "+525500000000" } },
      },
      include: { patient: true },
    });
    return {
      userId: user.id,
      patientId: user.patient!.id,
      email: address,
      password,
    };
  }
  const claim = async (
    value: string,
    address: string,
    password: string,
    existingAccount = false,
  ) =>
    (await as(null)).patientPortal.claim({
      token: value,
      email: address,
      password,
      existingAccount,
      acceptedTerms: true,
    });

  it("activa la ficha con el correo del paciente y un solo uso", async () => {
    const clinic = await clinicWithDoctor();
    const contactEmail = email();
    const patient = await ficha(clinic, { contactEmail });
    const value = await invite(clinic, patient.id);
    const inspected = await (
      await as(null)
    ).patientPortal.inspect({
      token: value,
    });
    expect(inspected.result).toMatchObject({
      contactEmail,
      alreadyActive: false,
    });
    expect((await claim(value, contactEmail, "corta1234")).error).toBe(
      "WEAK_PASSWORD",
    );
    const result = await claim(
      value,
      ` ${contactEmail.toUpperCase()} `,
      "unaClaveLarga",
    );
    expect(result.error).toBeNull();
    const user = await db.user.findUniqueOrThrow({
      where: { id: patient.userId },
    });
    expect(user).toMatchObject({
      email: contactEmail,
      username: null,
      isGuest: false,
      phone: "+525599998888",
    });
    expect(await verify(user.password!, "unaClaveLarga")).toBe(true);
    expect((await claim(value, email(), "unaClaveLarga")).error).toBe(
      "INVALID_INVITATION",
    );
  });

  it("activa importaciones viejas con el correo en su propio usuario o en otra ficha", async () => {
    const [first, second] = [
      await clinicWithDoctor(),
      await clinicWithDoctor(),
    ];
    const own = email();
    const imported = await ficha(first, { userEmail: own });
    const ownResult = await claim(
      await invite(first, imported.id),
      own,
      "unaClaveLarga",
    );
    expect(ownResult.error).toBeNull();

    const shared = email();
    const other = await ficha(first, { userEmail: shared });
    const mine = await ficha(second, { contactEmail: shared });
    const result = await claim(
      await invite(second, mine.id),
      shared,
      "unaClaveLarga",
    );
    expect(result.error).toBeNull();
    // La otra ficha conserva su correo de contacto y no se une a la cuenta.
    expect(
      await db.patient.findUniqueOrThrow({
        where: { id: other.id },
        include: { user: true, accountLink: true },
      }),
    ).toMatchObject({
      contactEmail: shared,
      accountLink: null,
      user: { email: null, isGuest: true },
    });
  });

  it("vincula una cuenta existente solo con su contraseña", async () => {
    const clinic = await clinicWithDoctor();
    const existing = await account();
    const patient = await ficha(clinic);
    const value = await invite(clinic, patient.id);
    const wrong = await claim(value, existing.email, "otraClaveLarga");
    const missing = await claim(value, email(), "otraClaveLarga", true);
    expect(wrong.error).toBe("ACCOUNT_CONFLICT");
    expect(missing).toEqual(wrong);
    expect(
      await db.patientAccountLink.count({ where: { patientId: patient.id } }),
    ).toBe(0);
    const linked = await claim(value, existing.email, existing.password, true);
    expect(linked.error).toBeNull();
    expect(
      await db.patientAccountLink.findUnique({
        where: { patientId: patient.id },
      }),
    ).toMatchObject({ userId: existing.userId, active: true });
    expect(
      await db.user.findUniqueOrThrow({ where: { id: patient.userId } }),
    ).toMatchObject({ isGuest: true, password: null, email: null });
  });

  it("vincula con la sesión del paciente y rechaza otros roles o enlaces usados", async () => {
    const clinic = await clinicWithDoctor();
    const existing = await account();
    const patient = await ficha(clinic);
    const value = await invite(clinic, patient.id);
    const input = { token: value, confirmed: true as const };
    const doctor = await as(clinic.userId, "DOCTOR");
    expect((await doctor.patientPortal.linkToMyAccount(input)).status).toBe(
      403,
    );
    // Un token de sesión manipulado no basta: el rol se comprueba en la base.
    const forged = await as(clinic.userId, "PATIENT");
    expect((await forged.patientPortal.linkToMyAccount(input)).status).toBe(
      403,
    );
    const caller = await as(existing.userId);
    expect(
      (await caller.patientPortal.linkToMyAccount(input)).error,
    ).toBeNull();
    expect((await caller.patientPortal.linkToMyAccount(input)).error).toBe(
      "INVALID_INVITATION",
    );
  });

  it("limita los intentos de cada enlace", async () => {
    const clinic = await clinicWithDoctor();
    const existing = await account();
    const value = await invite(clinic, (await ficha(clinic)).id);
    for (let attempt = 0; attempt < 8; attempt++)
      await claim(value, existing.email, "claveEquivocada", true);
    expect(
      (await claim(value, existing.email, existing.password, true)).error,
    ).toBe("INVITATION_LIMITED");
  });

  it("muestra todos los doctores y registros firmados de las fichas vinculadas", async () => {
    const [first, second, stranger] = [
      await clinicWithDoctor(),
      await clinicWithDoctor(true),
      await clinicWithDoctor(true),
    ];
    const existing = await account();
    const caller = await as(existing.userId);
    expect((await caller.patientDoctors.list()).result).toEqual([]);

    const pending = await ficha(first);
    await db.service.create({
      data: {
        doctorId: first.doctorId,
        clinicId: first.clinicId,
        name: "Consulta",
        description: "General",
        price: 500,
        priceCents: 50000,
        duration: 30,
      },
    });
    const date = new Date(Date.now() + 3 * day);
    date.setUTCHours(0, 0, 0, 0);
    // Con el segundo doctor solo hay una cita, sin alta como paciente.
    const [appointment, other] = await Promise.all(
      [second, stranger].map(async (clinic, index) =>
        db.appointment.create({
          data: {
            serviceId: (
              await db.service.create({
                data: {
                  doctorId: clinic.doctorId,
                  clinicId: clinic.clinicId,
                  name: "Consulta anterior",
                  description: "General",
                  price: 500,
                  priceCents: 50000,
                  duration: 30,
                  isActive: false,
                },
              })
            ).id,
            doctorId: clinic.doctorId,
            clinicId: clinic.clinicId,
            patientId: index === 0 ? existing.patientId : pending.id,
            date,
            time: "10:00",
            duration: 30,
            reason: "Revisión",
            status: "CONFIRMED",
            ...(index === 1 ? { paymentHoldUntil: date } : {}),
          },
        }),
      ),
    );
    const encounter = await db.clinicalEncounter.create({
      data: {
        clinicId: first.clinicId,
        doctorId: first.doctorId,
        patientId: pending.id,
        authoredByUserId: first.userId,
        status: "SIGNED",
        encounterAt: new Date(),
        signedAt: new Date(),
        patientSummary: "Resumen",
      },
    });
    await db.clinicalPrescription.create({
      data: {
        clinicId: first.clinicId,
        doctorId: first.doctorId,
        patientId: pending.id,
        encounterId: encounter.id,
        issuedByUserId: first.userId,
      },
    });
    const before = await (await as(existing.userId)).clinical.mySignedRecords();
    expect(before.result?.encounters).toEqual([]);
    expect(before.result?.prescriptions).toEqual([]);

    const value = await invite(first, pending.id);
    const patient = await as(existing.userId);
    await patient.patientPortal.linkToMyAccount({
      token: value,
      confirmed: true,
    });
    const doctors = (await patient.patientDoctors.list()).result!;
    expect(doctors.map((doctor) => doctor.doctorId).sort()).toEqual(
      [first.doctorId, second.doctorId].sort(),
    );
    expect(
      doctors.find((doctor) => doctor.doctorId === first.doctorId),
    ).toMatchObject({ name: first.name, canBook: true, nextAppointment: null });
    // Verificado, pero todavía sin servicios activos.
    expect(
      doctors.find((doctor) => doctor.doctorId === second.doctorId),
    ).toMatchObject({
      canBook: false,
      nextAppointment: { id: appointment!.id, time: "10:00" },
    });
    expect(
      doctors.some((doctor) => doctor.nextAppointment?.id === other!.id),
    ).toBe(false);

    const records = await patient.clinical.mySignedRecords();
    expect(records.result?.encounters.map(({ id }) => id)).toEqual([
      encounter.id,
    ]);
    expect(records.result?.prescriptions).toHaveLength(1);
    expect(
      await db.clinicalAuditEvent.count({
        where: {
          actorUserId: existing.userId,
          patientId: pending.id,
          clinicId: first.clinicId,
          action: "PATIENT_SIGNED_RECORDS_READ",
        },
      }),
    ).toBe(1);
  });

  it("recupera la contraseña sin revelar cuentas y con un enlace de un uso", async () => {
    const existing = await account();
    await db.user.update({
      where: { id: existing.userId },
      data: { phone: "5512345678" },
    });
    const clinic = await clinicWithDoctor();
    const guestEmail = email();
    await ficha(clinic, { userEmail: guestEmail });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const request = async (address: string) =>
      (await as(null)).auth.requestPasswordReset({ email: address });

    const unknown = await request(email());
    expect(log).not.toHaveBeenCalled();
    const disabled = await request(existing.email);
    expect(disabled).toEqual(unknown);
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain(existing.email);

    state.env = {
      APP_URL: "https://docallia.example",
      SENT_ENABLED: "true",
      SENT_SANDBOX: "false",
      DEMO_MODE: "false",
      SENT_PASSWORD_RESET_TEMPLATE: "reset",
    };
    const resets = () =>
      db.passwordResetToken.findMany({
        where: { userId: existing.userId },
        orderBy: { createdAt: "asc" },
      });
    const link = async (id: string) => {
      const message = await db.messageOutbox.findUniqueOrThrow({
        where: { idempotencyKey: `password-reset:${id}` },
      });
      const { reset_url } = message.payload as { reset_url: string };
      return {
        message,
        token: new URL(reset_url).searchParams.get("token")!,
      };
    };
    try {
      expect(await request(guestEmail)).toEqual(unknown);
      expect(await request(existing.email)).toEqual(unknown);
      expect(await request(existing.email.toUpperCase())).toEqual(unknown);
      const [first, second] = await resets();
      const old = await link(first!.id);
      const current = await link(second!.id);
      // Teléfono de la cuenta, no el de la ficha.
      expect(current.message.recipient).toBe("+525512345678");
      expect(second!.tokenHash).not.toBe(current.token);
      const reset = async (value: string) =>
        (await as(null)).auth.resetPassword({
          token: value,
          password: "claveNuevaLarga",
        });
      expect((await reset(old.token)).error).toBe("INVALID_RESET_LINK");
      expect((await reset(current.token)).error).toBeNull();
      expect((await reset(current.token)).error).toBe("INVALID_RESET_LINK");
      const user = await db.user.findUniqueOrThrow({
        where: { id: existing.userId },
      });
      expect(await verify(user.password!, "claveNuevaLarga")).toBe(true);

      await request(existing.email);
      await request(existing.email);
      expect(await resets()).toHaveLength(3);
      const last = (await resets()).at(-1)!;
      await db.passwordResetToken.update({
        where: { id: last.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expect((await reset((await link(last.id)).token)).error).toBe(
        "INVALID_RESET_LINK",
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain(current.token);
    } finally {
      state.env = {};
      log.mockRestore();
    }
  });

  it("permite configurar durante la prueba y conserva todo al vencer", async () => {
    const clinic = await clinicWithDoctor();
    let doctor = await as(clinic.userId, "DOCTOR");
    const summary = (await doctor.billing.summary()).result!;
    expect(summary).toMatchObject({
      status: "TRIALING",
      trialDaysLeft: 15,
      trialExpired: false,
      hasSubscription: false,
    });
    expect(
      (
        await settled(() =>
          doctor.workspace.locations.create({
            name: "Sede",
            address: "Calle 1 #100",
          }),
        )
      ).error,
    ).toBeNull();
    expect(
      (
        await doctor.services.create({
          name: "Consulta",
          description: "General",
          price: 500,
          duration: 30,
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await settled(() =>
          doctor.schedule.create({
            dayOfWeek: 1,
            startTime: "09:00",
            endTime: "14:00",
          }),
        )
      ).error,
    ).toBeNull();

    await db.clinicSubscription.update({
      where: { clinicId: clinic.clinicId },
      data: { trialEndsAt: new Date(Date.now() - 1000) },
    });
    doctor = await as(clinic.userId, "DOCTOR");
    expect((await doctor.billing.summary()).result).toMatchObject({
      status: "PAUSED",
      trialDaysLeft: 0,
      trialExpired: true,
    });
    expect((await doctor.services.getMyServices()).result).toHaveLength(1);
    expect((await doctor.schedule.getMine()).result).toHaveLength(1);
    expect((await doctor.workspace.locations.list()).result).toHaveLength(1);
  });

  it("no acepta invitaciones de doctor con la prueba vencida", async () => {
    const [owner, guest] = [await clinicWithDoctor(), await clinicWithDoctor()];
    await db.clinicSubscription.update({
      where: { clinicId: owner.clinicId },
      data: { plan: "ENTERPRISE", trialEndsAt: new Date(Date.now() - 1000) },
    });
    const { createInvitationToken, hashInvitationToken } = await import(
      "~/server/domain/workspaces/invitation-token"
    );
    const value = createInvitationToken();
    const address = email();
    await db.clinicInvitation.create({
      data: {
        clinicId: owner.clinicId,
        invitedByUserId: owner.userId,
        email: address,
        role: "DOCTOR",
        tokenHash: hashInvitationToken(value),
        expiresAt: new Date(Date.now() + day),
      },
    });
    state.session = {
      user: { id: guest.userId, role: "DOCTOR", email: address } as never,
      expires: "2099-01-01",
    };
    const caller = createCaller(
      await createTRPCContext({ headers: new Headers() }),
    );
    expect(
      (await caller.workspace.invitations.accept({ token: value })).error,
    ).toBe("WORKSPACE_INACTIVE");
  });
});
