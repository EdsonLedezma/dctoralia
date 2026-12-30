import { z } from "zod";
import { protectedProcedure } from "~/server/api/trpc";
import {
  bookingPhone,
  contactInput,
} from "~/server/domain/booking/guest-booking.schema";
import { GuestBookingError } from "~/server/domain/booking/guest-booking";
import {
  patientClinicalScope,
  resolveClinicalActor,
} from "~/server/domain/clinical/access";
import { managedByPatient } from "~/server/domain/patients/relationship";
import { recordClinicalRead } from "~/server/domain/clinical/audit";
import {
  readOwnHistory,
  saveOwnHistory,
} from "~/server/domain/patients/basic-history";
import { readPatientProfile } from "~/server/domain/patients/medical-history-access";
import {
  adoptPatient,
  invitePatient,
  PatientActionError,
  registerPatient,
} from "~/server/domain/patients/register";
import { trpcFailure, trpcSuccess } from "~/types/trpc-response";
import { staffWorkspace } from "./guest-booking";

const patientId = z.string().cuid();
const doctorId = z.string().cuid().optional();
const contactEmail = z.string().trim().toLowerCase().email().max(254);
const birthDate = z
  .date()
  .min(new Date("1900-01-01T00:00:00Z"))
  .refine((value) => value <= new Date(), "Revisa la fecha de nacimiento.");
const gender = z.string().trim().max(80);
const address = z.string().trim().max(300);
const list = z
  .array(z.string().trim().max(200))
  .max(100)
  .transform((items) => {
    const seen = new Set<string>();
    return items.filter((item) => {
      const key = item.toLocaleLowerCase("es");
      if (!item || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

/** Reads the active clinic through the role-checked staff workspace. */
async function staffActor(
  ctx: Parameters<typeof staffWorkspace>[0],
  requestedDoctorId?: string,
) {
  const workspace = await staffWorkspace(ctx, requestedDoctorId);
  return {
    userId: ctx.session.user.id,
    doctorId: workspace.doctorId,
    clinicId: workspace.clinicId,
  };
}

function staffFailure(error: unknown) {
  if (error instanceof PatientActionError)
    return trpcFailure(error.code, error.message, error.status);
  if (error instanceof GuestBookingError)
    return trpcFailure("FORBIDDEN", error.message, error.status);
  console.error("Unable to save patient");
  return trpcFailure(
    "INTERNAL_ERROR",
    "No se pudo guardar. Inténtalo de nuevo.",
    500,
  );
}

async function clinicalActor(ctx: Parameters<typeof staffWorkspace>[0]) {
  return resolveClinicalActor({
    db: ctx.db,
    userId: ctx.session.user.id,
    role: ctx.session.user.role,
    workspace: await ctx.getWorkspace(),
  });
}

const clinicalAccessRequired = () =>
  trpcFailure(
    "CLINICAL_ACCESS_REQUIRED",
    "Acceso clínico al consultorio requerido",
    403,
  );
const patientNotFound = () =>
  trpcFailure("PATIENT_NOT_FOUND", "Paciente no encontrado", 404);

/** What a doctor (or their reception) does with the people in their agenda. */
export const patientStaffProcedures = {
  register: protectedProcedure
    .input(
      z.object({
        name: contactInput.shape.name,
        phone: bookingPhone,
        email: contactEmail.optional(),
        birthDate: birthDate.optional(),
        gender: gender.optional(),
        address: address.optional(),
        contactConsent: z.boolean(),
        sendInvitation: z.boolean(),
        allowDuplicate: z.boolean().optional(),
        doctorId,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const { doctorId: requested, ...details } = input;
        const actor = await staffActor(ctx, requested);
        return trpcSuccess(
          await registerPatient(ctx.db, actor, details),
          "Paciente registrado",
          201,
        );
      } catch (error) {
        return staffFailure(error);
      }
    }),

  adopt: protectedProcedure
    .input(
      z.object({
        patientId,
        sendInvitation: z.boolean(),
        contactConsent: z.boolean().optional(),
        doctorId,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const actor = await staffActor(ctx, input.doctorId);
        return trpcSuccess(
          await adoptPatient(ctx.db, actor, input),
          "Ya es tu paciente",
        );
      } catch (error) {
        return staffFailure(error);
      }
    }),

  invite: protectedProcedure
    .input(
      z.object({
        patientId,
        contactConsent: z.boolean().optional(),
        doctorId,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const actor = await staffActor(ctx, input.doctorId);
        return trpcSuccess(
          await invitePatient(ctx.db, actor, input),
          "Invitación lista",
        );
      } catch (error) {
        return staffFailure(error);
      }
    }),

  updateDetails: protectedProcedure
    .input(
      z.object({
        patientId,
        name: contactInput.shape.name.optional(),
        phone: bookingPhone.optional(),
        contactEmail: contactEmail.nullable().optional(),
        birthDate: birthDate.nullable().optional(),
        gender: gender.nullable().optional(),
        address: address.nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const actor = await clinicalActor(ctx);
      if (!actor) return clinicalAccessRequired();
      const { patientId: id, name, ...details } = input;
      try {
        return await ctx.db.$transaction(async (tx) => {
          const patient = await tx.patient.findFirst({
            where: { AND: [{ id }, patientClinicalScope(actor)] },
            select: { userId: true, user: { select: { isGuest: true } } },
          });
          if (!patient) return patientNotFound();
          if (
            await managedByPatient(tx, {
              patientId: id,
              clinicId: actor.clinicId,
            })
          )
            return trpcFailure(
              "MANAGED_BY_PATIENT",
              "Lo administra el paciente.",
              403,
            );
          // An account belongs to the person: only a ficha without one is renamed,
          // and its login phone never changes from here.
          if (name !== undefined && !patient.user.isGuest)
            return trpcFailure(
              "ACCOUNT_ACTIVE",
              "El paciente administra su nombre desde su cuenta.",
              403,
            );
          await tx.patient.update({ where: { id }, data: details });
          if (name !== undefined || details.phone !== undefined)
            await tx.user.updateMany({
              where: { id: patient.userId, isGuest: true },
              data: { name, phone: details.phone },
            });
          await tx.clinicalAuditEvent.create({
            data: {
              clinicId: actor.clinicId,
              patientId: id,
              actorUserId: actor.userId,
              resourceType: "PATIENT_PROFILE",
              resourceId: id,
              action: "PATIENT_DETAILS_UPDATED",
              metadata: {
                fields: Object.entries({ name, ...details })
                  .filter(([, value]) => value !== undefined)
                  .map(([field]) => field),
              },
            },
          });
          return trpcSuccess({ patientId: id }, "Datos actualizados");
        });
      } catch (error) {
        return staffFailure(error);
      }
    }),

  getBasicHistory: protectedProcedure
    .input(z.object({ patientId }))
    .query(async ({ ctx, input }) => {
      const actor = await clinicalActor(ctx);
      if (!actor) return clinicalAccessRequired();
      const patient = await ctx.db.patient.findFirst({
        where: { AND: [{ id: input.patientId }, patientClinicalScope(actor)] },
        select: { id: true },
      });
      if (!patient) return patientNotFound();
      const [{ hidden, profile }, own] = await Promise.all([
        readPatientProfile(ctx.db, {
          patientId: patient.id,
          clinicId: actor.clinicId,
        }),
        readOwnHistory(ctx.db, actor, patient.id),
      ]);
      await recordClinicalRead(ctx.db, actor, {
        resourceType: hidden ? "DOCTOR_PATIENT_HISTORY" : "MEDICAL_HISTORY",
        resourceId: patient.id,
        patientId: patient.id,
        action: hidden ? undefined : "MEDICAL_HISTORY_READ",
      });
      return trpcSuccess(
        { patientProfile: profile, hidden, own },
        "Antecedentes del paciente",
      );
    }),

  saveBasicHistory: protectedProcedure
    .input(
      z.object({
        patientId,
        /** Version the form was opened with; 0 when there was none. */
        version: z.number().int().min(0),
        bloodType: z
          .enum([
            "A_POS",
            "A_NEG",
            "B_POS",
            "B_NEG",
            "AB_POS",
            "AB_NEG",
            "O_POS",
            "O_NEG",
          ])
          .nullable(),
        allergies: list,
        medications: list,
        chronicDiseases: list,
        surgeries: list,
        immunizations: list,
        notes: z
          .string()
          .trim()
          .max(4_000)
          .transform((value) => value || null)
          .nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const actor = await clinicalActor(ctx);
      if (!actor) return clinicalAccessRequired();
      const { patientId: id, version, ...values } = input;
      try {
        const patient = await ctx.db.patient.findFirst({
          where: { AND: [{ id }, patientClinicalScope(actor)] },
          select: { id: true },
        });
        if (!patient) return patientNotFound();
        if (
          !(await saveOwnHistory(ctx.db, actor, {
            patientId: id,
            version,
            values,
          }))
        )
          return trpcFailure(
            "CONFLICT",
            "Tus datos cambiaron en otra ventana. Revisa la versión actual.",
            409,
          );
        return trpcSuccess({ patientId: id }, "Tus datos se guardaron");
      } catch (error) {
        return staffFailure(error);
      }
    }),
};
