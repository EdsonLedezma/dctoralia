import { z } from "zod";
import { hash, verify } from "argon2";
import { Prisma } from "@prisma/client";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { trpcFailure, trpcSuccess } from "~/types/trpc-response";
import {
  requestPasswordReset,
  resetPassword,
} from "~/server/domain/account/password-reset";
import { enforceRateLimit } from "~/server/security/rate-limit";
import { checkDoctorWithSep, resetLicenseReview } from "~/server/domain/doctor-verification/sep-review";

const registerSchema = z.object({
  name: z.string().min(2, "El nombre debe tener al menos 2 caracteres"),
  email: z.string().email("Email inválido"),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .regex(new RegExp(".*[A-Z].*"), "Debe contener una mayúscula")
    .regex(new RegExp(".*[a-z].*"), "Debe contener una minúscula")
    .regex(new RegExp(".*\\d.*"), "Debe contener un número")
    .regex(
      new RegExp(".*[`~<>?,./!@#$%^&*()\\-_+=\"'|{}\\[\\];:\\\\].*"),
      "Debe contener un carácter especial",
    ),
  phone: z.string().min(10, "El teléfono debe tener al menos 10 caracteres"),
  role: z.enum(["DOCTOR", "PATIENT"]),
  specialty: z.string().optional(),
  license: z.string().optional(),
});

const isVercelBlobUrl = (image: string) => {
  try {
    const url = new URL(image);
    return (
      url.protocol === "https:" &&
      /^[a-z0-9-]+\.(?:(?:public|private)\.)?blob\.vercel-storage\.com$/i.test(
        url.hostname,
      )
    );
  } catch {
    return false;
  }
};

const limitPasswordReset = (headers: Headers, identifiers: string[] = []) =>
  enforceRateLimit(
    new Request("https://docallia.internal/api/trpc", { headers }),
    "passwordReset",
    identifiers,
  );

export const authRouter = createTRPCRouter({
  requestPasswordReset: publicProcedure
    .input(
      z
        .object({ email: z.string().trim().toLowerCase().email().max(128) })
        .strict(),
    )
    .mutation(async ({ ctx, input }) => {
      const limited = await limitPasswordReset(ctx.headers, [
        `email:${input.email}`,
      ]);
      if (limited)
        return trpcFailure(
          "RATE_LIMITED",
          "Espera unos minutos antes de pedir otro enlace.",
          limited.status,
        );
      // A constant floor hides the extra work done when the account exists.
      const floor = new Promise((resolve) => setTimeout(resolve, 500));
      try {
        const outcome = await requestPasswordReset(ctx.db, input.email);
        if (outcome === "MESSAGING_DISABLED" || outcome === "PHONE_REQUIRED")
          console.error("Password reset message not sent:", outcome);
      } catch {
        console.error("Password reset message not sent: UNEXPECTED_ERROR");
      }
      await floor;
      return trpcSuccess(
        null,
        "Si hay una cuenta con ese correo, enviaremos un enlace por WhatsApp a su teléfono. Vence en 30 minutos.",
      );
    }),

  resetPassword: publicProcedure
    .input(
      z
        .object({
          token: z.string().min(40).max(100),
          password: z
            .string()
            .min(10, "La contraseña debe tener al menos 10 caracteres")
            .max(128),
        })
        .strict(),
    )
    .mutation(async ({ ctx, input }) => {
      const limited = await limitPasswordReset(ctx.headers);
      if (limited)
        return trpcFailure(
          "RATE_LIMITED",
          "Espera unos minutos antes de intentarlo otra vez.",
          limited.status,
        );
      try {
        const changed = await resetPassword(
          ctx.db,
          input.token,
          await hash(input.password),
        );
        return changed
          ? trpcSuccess(null, "Tu contraseña quedó guardada.")
          : trpcFailure(
              "INVALID_RESET_LINK",
              "El enlace venció o ya se usó. Pide otro.",
              409,
            );
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "No pudimos guardar tu contraseña. Inténtalo de nuevo.",
          500,
        );
      }
    }),

  register: publicProcedure
    .input(registerSchema)
    .mutation(async ({ ctx, input }) => {
      const { email, password, role, name, phone, specialty, license } = input;
      if (role === "PATIENT")
        return trpcFailure(
          "INVITATION_REQUIRED",
          "Tu doctor te enviará el enlace para activar tu cuenta después de atenderte.",
          403,
        );

      if (role === "DOCTOR" && (!specialty?.trim() || !license?.trim())) {
        return trpcFailure(
          "DOCTOR_FIELDS_REQUIRED",
          "Especialidad y cédula son obligatorias",
          400,
        );
      }
      try {
        const existingUser = await ctx.db.user.findFirst({
          where: {
            OR: [
              { email: email.trim().toLowerCase() },
              ...(role === "DOCTOR" && license
                ? [{ doctor: { license: license.trim() } }]
                : []),
            ],
          },
        });

        if (existingUser) {
          return trpcFailure(
            "USER_ALREADY_EXISTS",
            "El usuario ya existe",
            409,
          );
        }

        // Hash de la contraseña
        const hashedPassword = await hash(password);

        // Crear usuario
        const user = await ctx.db.user.create({
          data: {
            email: email.trim().toLowerCase(),
            name,
            password: hashedPassword,
            phone,
            role,
            ...(role === "DOCTOR" && specialty && license
              ? {
                  doctor: {
                    create: {
                      specialty: specialty.trim(),
                      license: license.trim(),
                      licenseVerificationStatus: "PENDING",
                      phone,
                    },
                  },
                }
              : { patient: { create: { phone } } }),
          },
          select: { id: true, doctor: { select: { id: true } } },
        });

        if (user.doctor) await checkDoctorWithSep(ctx.db, user.doctor.id).catch(() => undefined);

        return trpcSuccess(
          { userId: user.id },
          "Usuario creado exitosamente",
          201,
        );
      } catch (error: unknown) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          return trpcFailure(
            "USER_ALREADY_EXISTS",
            "El correo o la cédula ya están registrados",
            409,
          );
        }
        return trpcFailure("INTERNAL_ERROR", "Error al crear el usuario", 500);
      }
    }),

  getProfile: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.session.user.id;

    try {
      const user = await ctx.db.user.findUnique({
        where: { id: userId },
        include: {
          doctor: {
            include: {
              services: true,
              schedules: true,
              reviews: {
                include: {
                  patient: {
                    include: {
                      user: {
                        select: {
                          name: true,
                          image: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          patient: true,
        },
      });

      if (!user || !user.password) {
        return trpcFailure("USER_NOT_FOUND", "Usuario no encontrado", 404);
      }

      const { password: _, ...userWithoutPassword } = user;
      return trpcSuccess(
        userWithoutPassword,
        "Perfil recuperado correctamente",
      );
    } catch {
      return trpcFailure("INTERNAL_ERROR", "Error al obtener el perfil", 500);
    }
  }),

  updateProfile: protectedProcedure
    .input(
      z.object({
        name: z.string().min(2).optional(),
        email: z.string().email().optional(),
        phone: z.string().min(10).optional(),
        image: z.string().min(1).max(2048).nullable().optional(),
        specialty: z.string().optional(),
        about: z.string().optional(),
        experience: z.number().min(0).optional(),
        birthDate: z.date().nullable().optional(),
        gender: z.string().nullable().optional(),
        address: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const {
        specialty,
        about,
        experience,
        birthDate,
        gender,
        address,
        ...userFields
      } = input;

      if (typeof userFields.email === "string") {
        userFields.email = userFields.email.toLowerCase().trim();
      }

      if (userFields.image !== undefined && userFields.image !== null) {
        const rolePrefix =
          ctx.session.user.role === "PATIENT"
            ? `avatars/patients/${userId}/profile`
            : ctx.session.user.role === "DOCTOR"
              ? `avatars/doctors/${userId}/profile`
              : null;
        const isPrivateAvatarPath = Boolean(
          rolePrefix &&
            (userFields.image === rolePrefix ||
              userFields.image.startsWith(`${rolePrefix}-`)),
        );
        const isLegacyExternalDoctorImage =
          ctx.session.user.role === "DOCTOR" &&
          z.string().url().safeParse(userFields.image).success &&
          !isVercelBlobUrl(userFields.image);

        if (!isPrivateAvatarPath && !isLegacyExternalDoctorImage) {
          return trpcFailure(
            "INVALID_PROFILE_IMAGE",
            "La foto de perfil debe cargarse desde el almacenamiento privado.",
            400,
          );
        }
      }

      try {
        const recheck = await ctx.db.$transaction(async (tx) => {
          const previousName = userFields.name === undefined ? undefined :
            (await tx.user.findUnique({ where: { id: userId }, select: { name: true } }))?.name;
          // Update user basic info
          const updatedUser = await tx.user.update({
            where: { id: userId },
            data: userFields,
            include: {
              doctor: true,
              patient: true,
            },
          });

          // Update doctor specific fields if user is a doctor
          const doctor = updatedUser.doctor;
          if (updatedUser.role === "DOCTOR" && doctor) {
            const credentialsChanged = (previousName !== undefined && previousName !== updatedUser.name) ||
              (!!specialty && specialty !== doctor.specialty);
            await tx.doctor.update({
              where: { userId, updatedAt: doctor.updatedAt },
              data: {
                ...(credentialsChanged && resetLicenseReview),
                ...(specialty && { specialty }),
                ...(about !== undefined && { about }),
                ...(userFields.phone !== undefined && {
                  phone: userFields.phone,
                }),
                ...(experience !== undefined && { experience }),
              },
            });
            if (credentialsChanged) {
              await tx.doctorSepLookup.deleteMany({ where: { doctorId: doctor.id } });
              return doctor.id;
            }
          }

          // Update patient specific fields if user is a patient
          if (updatedUser.role === "PATIENT" && updatedUser.patient) {
            await tx.patient.update({
              where: { userId },
              data: {
                ...(birthDate !== undefined && { birthDate }),
                ...(gender !== undefined && { gender: gender || null }),
                ...(address !== undefined && { address }),
                ...(userFields.phone !== undefined && {
                  phone: userFields.phone,
                }),
              },
            });
          }
        });
        if (recheck) await checkDoctorWithSep(ctx.db, recheck).catch(() => undefined);

        return trpcSuccess(null, "Perfil actualizado exitosamente");
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "Error al actualizar el perfil",
          500,
        );
      }
    }),

  changePassword: protectedProcedure
    .input(
      z.object({
        currentPassword: z.string().min(1, "La contraseña actual es requerida"),
        newPassword: z
          .string()
          .min(8, "La contraseña debe tener al menos 8 caracteres")
          .regex(new RegExp(".*[A-Z].*"), "Debe contener una mayúscula")
          .regex(new RegExp(".*[a-z].*"), "Debe contener una minúscula")
          .regex(new RegExp(".*\\d.*"), "Debe contener un número")
          .regex(
            new RegExp(".*[`~<>?,./!@#$%^&*()\\-_+=\"'|{}\\[\\];:\\\\].*"),
            "Debe contener un carácter especial",
          ),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const { currentPassword, newPassword } = input;

      try {
        // Get current user with password
        const user = await ctx.db.user.findUnique({
          where: { id: userId },
          select: { password: true },
        });

        if (!user || !user.password) {
          return trpcFailure("USER_NOT_FOUND", "Usuario no encontrado", 404);
        }

        // Verify current password
        const isValidPassword = await verify(user.password, currentPassword);

        if (!isValidPassword) {
          return trpcFailure(
            "INVALID_CURRENT_PASSWORD",
            "La contraseña actual es incorrecta",
            401,
          );
        }

        // Hash new password
        const hashedNewPassword = await hash(newPassword);

        // Update password
        await ctx.db.user.update({
          where: { id: userId },
          data: { password: hashedNewPassword },
        });

        return trpcSuccess(null, "Contraseña actualizada exitosamente");
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "Error al cambiar la contraseña",
          500,
        );
      }
    }),
});
