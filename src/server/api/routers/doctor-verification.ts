import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import {
  licenseReviewInput,
  reviewDoctorLicense,
} from "~/server/domain/doctor-verification/review";

const reviewerProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const { id, role } = ctx.session.user;
  const reviewer =
    role === "ADMIN" &&
    (await ctx.db.user.findUnique({
      where: { id, role },
      select: { id: true },
    }));
  if (!reviewer)
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Solo los administradores de Dopilot pueden revisar cédulas.",
    });
  return next();
});

export const doctorVerificationRouter = createTRPCRouter({
  listPending: reviewerProcedure.query(({ ctx }) =>
    ctx.db.doctor.findMany({
      where: { licenseVerificationStatus: "PENDING" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 50,
      select: {
        id: true,
        license: true,
        specialty: true,
        user: { select: { name: true } },
      },
    }),
  ),
  review: reviewerProcedure
    .input(licenseReviewInput)
    .mutation(async ({ ctx, input }) => {
      if (!(await reviewDoctorLicense(ctx.db, ctx.session.user.id, input)))
        throw new TRPCError({
          code: "CONFLICT",
          message: "La cédula cambió o ya se revisó. Se actualizó la lista.",
        });
      return { status: input.decision };
    }),
});
