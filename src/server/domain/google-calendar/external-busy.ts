import type { Prisma } from "@prisma/client";
import { googleCalendarConfig } from "./config";

export async function getExternalBusyBlocks(
  db: Prisma.TransactionClient,
  doctors: readonly { doctorId: string; clinicId: string }[],
  start: Date,
  end: Date,
) {
  if (!doctors.length || !googleCalendarConfig()) return [];
  return db.googleCalendarBusyBlock.findMany({
    where: {
      endsAt: { gt: start },
      startsAt: { lt: end },
      OR: doctors.map(({ doctorId, clinicId }) => ({
        doctorId,
        source: {
          connection: {
            clinicId,
            doctor: {
              clinicId,
              user: {
                role: "DOCTOR",
                clinicMemberships: {
                  some: { clinicId, role: { not: "RECEPTIONIST" } },
                },
              },
            },
          },
        },
      })),
    },
    select: { doctorId: true, startsAt: true, endsAt: true },
  });
}
