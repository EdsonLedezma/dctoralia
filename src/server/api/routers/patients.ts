import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { z } from "zod";
import { trpcFailure, trpcSuccess } from "~/types/trpc-response";
import type { Prisma } from "@prisma/client";
import {
  patientScopeForActor,
  patientSelfScopeForActor,
} from "~/server/domain/authorization/access-policy";
import {
  patientClinicalScope,
  resolveClinicalActor,
} from "~/server/domain/clinical/access";
import { recordClinicalRead } from "~/server/domain/clinical/audit";
import { scheduleAppointmentReminders } from "~/server/domain/messaging/appointment-reminders";
import { scheduleFollowUpReminder } from "~/server/domain/messaging/follow-up-reminders";

import { patientProfileData } from "~/server/domain/patients/create-profile";
import { accountClinicScope } from "~/server/domain/patients/medical-history-access";
import {
  accountMessagingClinicScope,
  clinicFichaScope,
} from "~/server/domain/patients/message-consent";
import { accountPatientScope } from "~/server/domain/patients/relationship";
import { patientStaffProcedures } from "./patients-staff";

const medicalHistorySharingPolicyVersion = "medical-history-sharing-v1";

function actorFromSession(sessionUser: {
  id: string;
  role: "DOCTOR" | "PATIENT" | "ADMIN";
}) {
  return { id: sessionUser.id, role: sessionUser.role } as const;
}

const consentActive = (
  consent: { consentedAt: Date | null; revokedAt: Date | null } | undefined,
) => !!consent?.consentedAt && !consent.revokedAt;

export const usePatients = createTRPCRouter({
  ...patientStaffProcedures,

  // Alta con una cuenta existente (administración). Los doctores usan register.
  create: protectedProcedure
    .input(
      z.object({
        userId: z.string(),
        phone: z.string(),
        birthDate: z.date().optional(),
        gender: z.string().optional(),
        address: z.string().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      if (ctx.session.user.role !== "ADMIN") {
        return trpcFailure(
          "FORBIDDEN",
          "Sólo los administradores pueden crear perfiles para una cuenta",
          403,
        );
      }
      try {
        const user = await ctx.db.user.findUnique({
          where: { id: input.userId },
          select: { id: true, role: true, patient: { select: { id: true } } },
        });
        if (!user || user.role !== "PATIENT") {
          return trpcFailure(
            "PATIENT_USER_REQUIRED",
            "El usuario debe tener rol de paciente",
            400,
          );
        }
        if (user.patient) {
          return trpcFailure(
            "PATIENT_ALREADY_EXISTS",
            "El perfil de paciente ya existe",
            409,
          );
        }

        const newPatient = await ctx.db.patient.create({
          data: patientProfileData(input),
        });
        return trpcSuccess(newPatient, "Paciente creado correctamente", 201);
      } catch {
        return trpcFailure("INTERNAL_ERROR", "Error al crear paciente", 500);
      }
    }),

  // CRUD de historial médico básico del paciente
  upsertMedicalHistory: protectedProcedure
    .input(
      z.object({
        patientId: z.string(),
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
          .nullable()
          .optional(),
        allergies: z.array(z.string()).default([]),
        medications: z.array(z.string()).default([]),
        chronicDiseases: z.array(z.string()).default([]),
        surgeries: z.array(z.string()).default([]),
        immunizations: z.array(z.string()).default([]),
        healthStatus: z
          .enum(["HEALTHY", "LOW_IMMUNITY", "SICK_LOW_RISK", "SICK_HIGH_RISK"])
          .optional(),
        height: z.string().max(16).optional(),
        weight: z.string().max(16).optional(),
        emergencyName: z.string().max(120).optional(),
        emergencyPhone: z.string().max(40).optional(),
        emergencyRelation: z.string().max(80).optional(),
        insuranceProvider: z.string().max(120).optional(),
        insuranceNumber: z.string().max(80).optional(),
        notes: z.string().optional(),
        /** Version the form was opened with; omit it to save without comparing. */
        lastUpdated: z.date().nullable().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      if (ctx.session.user.role !== "PATIENT") {
        return trpcFailure(
          "FORBIDDEN",
          "Sólo el paciente puede editar su perfil de salud",
          403,
        );
      }

      try {
        const patient = await ctx.db.patient.findFirst({
          where: { id: input.patientId, userId: ctx.session.user.id },
          select: { id: true },
        });
        if (!patient) {
          return trpcFailure(
            "PATIENT_NOT_FOUND",
            "Paciente no encontrado",
            404,
          );
        }

        const history = await ctx.db.$transaction(async (tx) => {
          if (input.lastUpdated !== undefined) {
            const current = await tx.medicalHistory.findUnique({
              where: { patientId: patient.id },
              select: { lastUpdated: true },
            });
            if (current?.lastUpdated.getTime() !== input.lastUpdated?.getTime())
              return null;
          }
          return tx.medicalHistory.upsert({
            where: { patientId: patient.id },
            update: {
              bloodType: input.bloodType,
              allergies: input.allergies,
              medications: input.medications,
              chronicDiseases: input.chronicDiseases,
              surgeries: input.surgeries,
              immunizations: input.immunizations,
              healthStatus: input.healthStatus,
              height: input.height,
              weight: input.weight,
              emergencyName: input.emergencyName,
              emergencyPhone: input.emergencyPhone,
              emergencyRelation: input.emergencyRelation,
              insuranceProvider: input.insuranceProvider,
              insuranceNumber: input.insuranceNumber,
              notes: input.notes,
              lastUpdated: new Date(),
            },
            create: {
              patientId: patient.id,
              bloodType: input.bloodType,
              allergies: input.allergies,
              medications: input.medications,
              chronicDiseases: input.chronicDiseases,
              surgeries: input.surgeries,
              immunizations: input.immunizations,
              healthStatus: input.healthStatus ?? "HEALTHY",
              height: input.height,
              weight: input.weight,
              emergencyName: input.emergencyName,
              emergencyPhone: input.emergencyPhone,
              emergencyRelation: input.emergencyRelation,
              insuranceProvider: input.insuranceProvider,
              insuranceNumber: input.insuranceNumber,
              notes: input.notes,
            },
          });
        });
        if (!history)
          return trpcFailure(
            "CONFLICT",
            "Tu historial cambió mientras lo editabas. Revisa la versión actual antes de guardar.",
            409,
          );
        return trpcSuccess(history, "Historial médico guardado");
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "Error al guardar historial médico",
          500,
        );
      }
    }),

  getMedicalHistory: protectedProcedure
    .input(z.object({ patientId: z.string() }))
    .query(async ({ input, ctx }) => {
      if (ctx.session.user.role !== "PATIENT") {
        return trpcFailure(
          "FORBIDDEN",
          "El historial completo sólo está disponible para el paciente.",
          403,
        );
      }
      const actor = actorFromSession(ctx.session.user);
      try {
        const patient = await ctx.db.patient.findFirst({
          where: {
            id: input.patientId,
            ...patientScopeForActor(actor),
          },
          select: { id: true },
        });
        if (!patient) {
          return trpcFailure(
            "PATIENT_NOT_FOUND",
            "Paciente no encontrado",
            404,
          );
        }

        // Every linked ficha shows the one profile kept in the account.
        const history = await ctx.db.medicalHistory.findFirst({
          where: { patient: { userId: actor.id } },
        });
        return trpcSuccess(history, "Historial médico");
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "Error al obtener historial médico",
          500,
        );
      }
    }),

  listMedicalHistorySharing: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.session.user.role !== "PATIENT") {
      return trpcFailure(
        "FORBIDDEN",
        "Sólo el paciente puede administrar este permiso.",
        403,
      );
    }
    const patient = await ctx.db.patient.findUnique({
      where: { userId: ctx.session.user.id },
      select: { id: true },
    });
    if (!patient)
      return trpcFailure("PATIENT_NOT_FOUND", "Perfil no encontrado", 404);

    const clinics = await ctx.db.clinic.findMany({
      where: accountClinicScope(ctx.session.user.id),
      select: {
        id: true,
        name: true,
        medicalHistoryConsents: {
          where: { patient: accountPatientScope(ctx.session.user.id) },
          select: { status: true, grantedAt: true, revokedAt: true },
          orderBy: { updatedAt: "desc" },
        },
      },
      orderBy: { name: "asc" },
    });
    return trpcSuccess(
      clinics.map(({ medicalHistoryConsents: consents, ...clinic }) => {
        const revoked = consents.find(({ status }) => status === "REVOKED");
        return {
          ...clinic,
          isGranted: !revoked,
          grantedAt: consents[0]?.grantedAt ?? null,
          revokedAt: revoked?.revokedAt ?? null,
        };
      }),
      "Permisos para compartir antecedentes",
    );
  }),

  setMedicalHistorySharing: protectedProcedure
    .input(z.object({ clinicId: z.string().cuid(), granted: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.session.user.role !== "PATIENT") {
        return trpcFailure(
          "FORBIDDEN",
          "Sólo el paciente puede administrar este permiso.",
          403,
        );
      }
      const patient = await ctx.db.patient.findUnique({
        where: { userId: ctx.session.user.id },
        select: { id: true },
      });
      if (!patient)
        return trpcFailure("PATIENT_NOT_FOUND", "Perfil no encontrado", 404);

      try {
        const consent = await ctx.db.$transaction(async (tx) => {
          const clinicAccess = await tx.clinic.findFirst({
            where: {
              AND: [
                { id: input.clinicId },
                accountClinicScope(ctx.session.user.id),
              ],
            },
            select: { id: true },
          });
          if (!clinicAccess) throw new Error("CLINIC_ACCESS_REQUIRED");

          const existing = await tx.medicalHistoryConsent.findUnique({
            where: {
              patientId_clinicId: {
                patientId: patient.id,
                clinicId: input.clinicId,
              },
            },
          });
          const desiredStatus = input.granted ? "GRANTED" : "REVOKED";
          const now = new Date();
          // Fichas linked to the account may hold an older answer.
          const others = await tx.medicalHistoryConsent.updateMany({
            where: {
              clinicId: input.clinicId,
              patientId: { not: patient.id },
              patient: accountPatientScope(ctx.session.user.id),
              status: { not: desiredStatus },
            },
            data: {
              status: desiredStatus,
              policyVersion: medicalHistorySharingPolicyVersion,
              ...(input.granted ? { grantedAt: now } : {}),
              revokedAt: input.granted ? null : now,
            },
          });
          if (existing?.status === desiredStatus && !others.count)
            return existing;

          const updated = await tx.medicalHistoryConsent.upsert({
            where: {
              patientId_clinicId: {
                patientId: patient.id,
                clinicId: input.clinicId,
              },
            },
            create: {
              patientId: patient.id,
              clinicId: input.clinicId,
              status: desiredStatus,
              policyVersion: medicalHistorySharingPolicyVersion,
              grantedAt: input.granted ? now : null,
              revokedAt: input.granted ? null : now,
            },
            update: {
              status: desiredStatus,
              policyVersion: medicalHistorySharingPolicyVersion,
              grantedAt: input.granted ? now : existing?.grantedAt,
              revokedAt: input.granted ? null : now,
            },
          });
          await tx.clinicalAuditEvent.create({
            data: {
              clinicId: input.clinicId,
              patientId: patient.id,
              actorUserId: ctx.session.user.id,
              resourceType: "MEDICAL_HISTORY_CONSENT",
              resourceId: updated.id,
              action: input.granted
                ? "MEDICAL_HISTORY_SHARING_GRANTED"
                : "MEDICAL_HISTORY_SHARING_REVOKED",
              metadata: { policyVersion: medicalHistorySharingPolicyVersion },
            },
          });
          return updated;
        });
        return trpcSuccess(
          { clinicId: consent.clinicId, granted: consent.status === "GRANTED" },
          input.granted ? "Permiso otorgado" : "Permiso revocado",
        );
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "CLINIC_ACCESS_REQUIRED"
        ) {
          return trpcFailure(
            "CLINIC_ACCESS_REQUIRED",
            "No existe una relación activa con este consultorio.",
            403,
          );
        }
        return trpcFailure(
          "INTERNAL_ERROR",
          "No se pudo actualizar el permiso.",
          500,
        );
      }
    }),

  listMessageReminderPreferences: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.session.user.role !== "PATIENT") {
      return trpcFailure(
        "FORBIDDEN",
        "Sólo el paciente puede administrar sus recordatorios.",
        403,
      );
    }
    const userId = ctx.session.user.id;
    const [clinics, consents] = await Promise.all([
      ctx.db.clinic.findMany({
        where: accountMessagingClinicScope(userId),
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      ctx.db.patientMessageConsent.findMany({
        where: { patient: accountPatientScope(userId) },
        select: {
          clinicId: true,
          channel: true,
          purpose: true,
          consentedAt: true,
          revokedAt: true,
        },
        orderBy: { updatedAt: "asc" },
      }),
    ]);
    return trpcSuccess(
      clinics.map((clinic) => ({
        ...clinic,
        channels: (["SMS", "WHATSAPP"] as const).map((channel) => ({
          channel,
          purposes: (
            [
              "APPOINTMENT_REMINDER",
              "FOLLOW_UP_REMINDER",
              "WAITLIST_OFFER",
            ] as const
          ).map((purpose) => {
            // Any ficha that still receives messages counts as turned on.
            const matches = consents.filter(
              (consent) =>
                consent.clinicId === clinic.id &&
                consent.channel === channel &&
                consent.purpose === purpose,
            );
            const consent = matches.find(consentActive) ?? matches.at(-1);
            return {
              purpose,
              enabled: consentActive(consent),
              updatedAt: consent?.revokedAt ?? consent?.consentedAt ?? null,
            };
          }),
        })),
      })),
      "Preferencias de avisos",
    );
  }),

  setMessageReminderPreference: protectedProcedure
    .input(
      z.object({
        clinicId: z.string().cuid(),
        channel: z.enum(["SMS", "WHATSAPP"]),
        purpose: z.enum([
          "APPOINTMENT_REMINDER",
          "FOLLOW_UP_REMINDER",
          "WAITLIST_OFFER",
        ]),
        enabled: z.boolean(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      if (ctx.session.user.role !== "PATIENT") {
        return trpcFailure(
          "FORBIDDEN",
          "Sólo el paciente puede administrar sus recordatorios.",
          403,
        );
      }
      const userId = ctx.session.user.id;

      try {
        const result = await ctx.db.$transaction(async (tx) => {
          const consentKey = {
            clinicId: input.clinicId,
            channel: input.channel,
            purpose: input.purpose,
          };
          const fichas = await tx.patient.findMany({
            where: {
              AND: [
                accountPatientScope(userId),
                clinicFichaScope(input.clinicId),
              ],
            },
            select: {
              id: true,
              patientMessageConsents: { where: consentKey },
            },
            orderBy: { createdAt: "asc" },
          });
          const [first] = fichas;
          if (!first) throw new Error("CLINIC_ACCESS_REQUIRED");
          const patientIds = fichas.map(({ id }) => id);
          const now = new Date();
          if (
            fichas.every(
              ({ patientMessageConsents: [consent] }) =>
                consentActive(consent) === input.enabled,
            )
          )
            return { enabled: input.enabled };
          // The answer applies to every ficha of the account in this clinic.
          for (const {
            id,
            patientMessageConsents: [existing],
          } of fichas) {
            if (existing && consentActive(existing) === input.enabled) continue;
            await tx.patientMessageConsent.upsert({
              where: {
                patientId_clinicId_channel_purpose: {
                  patientId: id,
                  ...consentKey,
                },
              },
              create: {
                patientId: id,
                ...consentKey,
                consentedAt: input.enabled ? now : null,
                revokedAt: input.enabled ? null : now,
              },
              update: input.enabled
                ? { consentedAt: now, revokedAt: null }
                : { revokedAt: now },
            });
          }
          await tx.clinicalAuditEvent.create({
            data: {
              clinicId: input.clinicId,
              patientId: first.id,
              actorUserId: userId,
              resourceType: "PATIENT_MESSAGE_CONSENT",
              resourceId: first.id,
              action: input.enabled
                ? `${input.purpose}_OPTED_IN`
                : `${input.purpose}_OPTED_OUT`,
              metadata: { channel: input.channel, purpose: input.purpose },
            },
          });
          if (!input.enabled) {
            const correlationIds =
              input.purpose === "WAITLIST_OFFER"
                ? (
                    await tx.waitlistOffer.findMany({
                      where: {
                        entry: {
                          patientId: { in: patientIds },
                          clinicId: input.clinicId,
                        },
                        status: "PENDING",
                      },
                      select: { id: true },
                    })
                  ).map(({ id }) => id)
                : input.purpose === "APPOINTMENT_REMINDER"
                  ? (
                      await tx.appointment.findMany({
                        where: {
                          patientId: { in: patientIds },
                          clinicId: input.clinicId,
                          status: { in: ["PENDING", "CONFIRMED"] },
                        },
                        select: { id: true },
                      })
                    ).map(({ id }) => id)
                  : (
                      await tx.followUpTask.findMany({
                        where: {
                          patientId: { in: patientIds },
                          clinicId: input.clinicId,
                          status: { in: ["OPEN", "IN_PROGRESS"] },
                        },
                        select: { id: true },
                      })
                    ).map(({ id }) => id);
            if (correlationIds.length) {
              await tx.messageOutbox.updateMany({
                where: {
                  correlationId: { in: correlationIds },
                  channel: input.channel,
                  idempotencyKey: {
                    startsWith:
                      input.purpose === "APPOINTMENT_REMINDER"
                        ? "appointment-reminder:"
                        : input.purpose === "WAITLIST_OFFER"
                          ? "waitlist-offer:"
                          : "follow-up-reminder:",
                  },
                  status: { in: ["PENDING", "FAILED"] },
                },
                data: {
                  status: "CANCELLED",
                  lastErrorCode: "PATIENT_OPTED_OUT",
                },
              });
            }
          } else if (input.purpose === "APPOINTMENT_REMINDER") {
            const appointments = await tx.appointment.findMany({
              where: {
                patientId: { in: patientIds },
                clinicId: input.clinicId,
                status: { in: ["PENDING", "CONFIRMED"] },
                date: {
                  // Appointments are stored as UTC calendar days while the
                  // product calendar is Mexico-local; include the prior UTC day.
                  gte: new Date(
                    Date.UTC(
                      now.getUTCFullYear(),
                      now.getUTCMonth(),
                      now.getUTCDate() - 1,
                    ),
                  ),
                  lte: new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000),
                },
              },
              include: {
                patient: {
                  select: {
                    id: true,
                    phone: true,
                    user: { select: { name: true } },
                  },
                },
                doctor: { select: { user: { select: { name: true } } } },
              },
              orderBy: [{ date: "asc" }, { time: "asc" }],
              take: 100,
            });
            for (const appointment of appointments) {
              await scheduleAppointmentReminders(tx, appointment, now);
            }
          } else {
            const tasks = await tx.followUpTask.findMany({
              where: {
                patientId: { in: patientIds },
                clinicId: input.clinicId,
                status: { in: ["OPEN", "IN_PROGRESS"] },
                dueAt: { gt: now },
              },
              include: {
                patient: {
                  select: {
                    phone: true,
                    user: { select: { name: true } },
                  },
                },
              },
              orderBy: { dueAt: "asc" },
              take: 100,
            });
            for (const task of tasks) {
              await scheduleFollowUpReminder(tx, task, now, input.channel);
            }
          }
          return { enabled: input.enabled };
        });
        return trpcSuccess(
          result,
          input.enabled
            ? "Recordatorios activados"
            : "Recordatorios desactivados",
        );
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "CLINIC_ACCESS_REQUIRED"
        ) {
          return trpcFailure(
            "CLINIC_ACCESS_REQUIRED",
            "No existe una relación con este consultorio.",
            403,
          );
        }
        return trpcFailure(
          "INTERNAL_ERROR",
          "No se pudo guardar la preferencia.",
          500,
        );
      }
    }),

  // Obtener paciente por ID
  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ input, ctx }) => {
      const actor = actorFromSession(ctx.session.user);
      try {
        const clinicalActor =
          actor.role === "DOCTOR"
            ? await resolveClinicalActor({
                db: ctx.db,
                userId: ctx.session.user.id,
                role: ctx.session.user.role,
                workspace: await ctx.getWorkspace(),
              })
            : null;
        if (actor.role === "DOCTOR" && !clinicalActor) {
          return trpcFailure(
            "CLINICAL_ACCESS_REQUIRED",
            "Acceso al consultorio requerido",
            403,
          );
        }
        const patient = await ctx.db.patient.findFirst({
          where: {
            id: input.id,
            ...(clinicalActor
              ? patientClinicalScope(clinicalActor)
              : patientScopeForActor(actor)),
          },
          include: { user: { select: { name: true, email: true } } },
        });
        if (!patient) {
          return trpcFailure(
            "PATIENT_NOT_FOUND",
            "Paciente no encontrado",
            404,
          );
        }
        if (clinicalActor) {
          await recordClinicalRead(ctx.db, clinicalActor, {
            resourceType: "PATIENT_PROFILE",
            resourceId: patient.id,
            patientId: patient.id,
          });
        }
        return trpcSuccess(patient, "Paciente encontrado");
      } catch {
        return trpcFailure("INTERNAL_ERROR", "Error al buscar paciente", 500);
      }
    }),

  // Actualizar teléfono
  updatePhone: protectedProcedure
    .input(z.object({ id: z.string(), phone: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const ownershipScope = patientSelfScopeForActor(
        actorFromSession(ctx.session.user),
      );
      if (!ownershipScope) {
        return trpcFailure("FORBIDDEN", "No puedes editar este paciente", 403);
      }
      try {
        const ownedPatient = await ctx.db.patient.findFirst({
          where: { id: input.id, ...ownershipScope },
          select: { id: true },
        });
        if (!ownedPatient) {
          return trpcFailure(
            "PATIENT_NOT_FOUND",
            "Paciente no encontrado",
            404,
          );
        }
        const patient = await ctx.db.patient.update({
          where: { id: ownedPatient.id },
          data: { phone: input.phone },
        });
        return trpcSuccess(patient.phone, "Teléfono actualizado correctamente");
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "Error al actualizar el teléfono",
          500,
        );
      }
    }),

  // Actualizar dirección
  updateAddress: protectedProcedure
    .input(z.object({ id: z.string(), address: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const ownershipScope = patientSelfScopeForActor(
        actorFromSession(ctx.session.user),
      );
      if (!ownershipScope) {
        return trpcFailure("FORBIDDEN", "No puedes editar este paciente", 403);
      }
      try {
        const ownedPatient = await ctx.db.patient.findFirst({
          where: { id: input.id, ...ownershipScope },
          select: { id: true },
        });
        if (!ownedPatient) {
          return trpcFailure(
            "PATIENT_NOT_FOUND",
            "Paciente no encontrado",
            404,
          );
        }
        const patient = await ctx.db.patient.update({
          where: { id: ownedPatient.id },
          data: { address: input.address },
        });
        return trpcSuccess(
          patient.address,
          "Dirección actualizada correctamente",
        );
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "Error al actualizar la dirección",
          500,
        );
      }
    }),

  // Actualizar fecha de nacimiento
  updateBirthDate: protectedProcedure
    .input(z.object({ id: z.string(), birthDate: z.date() }))
    .mutation(async ({ input, ctx }) => {
      const ownershipScope = patientSelfScopeForActor(
        actorFromSession(ctx.session.user),
      );
      if (!ownershipScope) {
        return trpcFailure("FORBIDDEN", "No puedes editar este paciente", 403);
      }
      try {
        const ownedPatient = await ctx.db.patient.findFirst({
          where: { id: input.id, ...ownershipScope },
          select: { id: true },
        });
        if (!ownedPatient) {
          return trpcFailure(
            "PATIENT_NOT_FOUND",
            "Paciente no encontrado",
            404,
          );
        }
        const patient = await ctx.db.patient.update({
          where: { id: ownedPatient.id },
          data: { birthDate: input.birthDate },
        });
        return trpcSuccess(
          patient.birthDate,
          "Fecha de nacimiento actualizada correctamente",
        );
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "Error al actualizar la fecha de nacimiento",
          500,
        );
      }
    }),

  // Actualizar género
  updateGender: protectedProcedure
    .input(z.object({ id: z.string(), gender: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const ownershipScope = patientSelfScopeForActor(
        actorFromSession(ctx.session.user),
      );
      if (!ownershipScope) {
        return trpcFailure("FORBIDDEN", "No puedes editar este paciente", 403);
      }
      try {
        const ownedPatient = await ctx.db.patient.findFirst({
          where: { id: input.id, ...ownershipScope },
          select: { id: true },
        });
        if (!ownedPatient) {
          return trpcFailure(
            "PATIENT_NOT_FOUND",
            "Paciente no encontrado",
            404,
          );
        }
        const patient = await ctx.db.patient.update({
          where: { id: ownedPatient.id },
          data: { gender: input.gender },
        });
        return trpcSuccess(patient.gender, "Género actualizado correctamente");
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "Error al actualizar el género",
          500,
        );
      }
    }),

  // Eliminar paciente
  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.session.user.role !== "ADMIN") {
        return trpcFailure(
          "FORBIDDEN",
          "Sólo un administrador puede eliminar pacientes",
          403,
        );
      }
      try {
        const deleted = await ctx.db.patient.delete({
          where: { id: input.id },
        });
        return trpcSuccess(deleted, "Paciente eliminado correctamente");
      } catch {
        return trpcFailure("INTERNAL_ERROR", "Error al eliminar paciente", 500);
      }
    }),

  // Obtener todos los pacientes (incluye datos básicos del usuario)
  getAll: protectedProcedure.query(async ({ ctx }) => {
    try {
      let where: Prisma.PatientWhereInput;
      if (ctx.session.user.role === "PATIENT") {
        where = { userId: ctx.session.user.id };
      } else if (ctx.session.user.role === "DOCTOR") {
        const clinicalActor = await resolveClinicalActor({
          db: ctx.db,
          userId: ctx.session.user.id,
          role: ctx.session.user.role,
          workspace: await ctx.getWorkspace(),
        });
        if (!clinicalActor) {
          return trpcFailure(
            "CLINICAL_ACCESS_REQUIRED",
            "Acceso al consultorio requerido",
            403,
          );
        }
        where = patientClinicalScope(clinicalActor);
      } else if (ctx.session.user.role === "ADMIN") {
        where = {};
      } else {
        return trpcFailure("FORBIDDEN", "No tienes acceso a pacientes", 403);
      }

      const patients = await ctx.db.patient.findMany({
        where,
        include: {
          user: {
            select: { id: true, name: true, email: true, image: true },
          },
        },
      });
      return trpcSuccess(patients, "Pacientes obtenidos correctamente");
    } catch {
      return trpcFailure(
        "INTERNAL_ERROR",
        "No fue posible obtener pacientes",
        500,
      );
    }
  }),
});
