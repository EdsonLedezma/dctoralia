import type { PrismaClient } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { env } from "~/env";
import { LEGAL_ENTITY } from "~/lib/legal/company";
import { plusCalendarDays } from "./business-days";

type ProcessorRelease = { version: string; releasedAt: Date; body: (clinicName: string) => string[] };

/**
 * Historial del contrato de encargo. Agrega una versión nueva al final en vez de editar
 * una publicada: las aceptaciones guardan el texto exacto que vio el propietario.
 */
export const PROCESSOR_RELEASES: readonly ProcessorRelease[] = [
  {
    version: "2026-12-24",
    releasedAt: new Date("2026-12-24T06:00:00Z"),
    body: (clinicName) => [
      `Responsable: ${clinicName}. Encargado: ${LEGAL_ENTITY.name}, operador de Docallia, con domicilio en ${LEGAL_ENTITY.address}.`,
      "Objeto y duración. El encargado aloja y procesa datos personales por cuenta del responsable para operar las citas, el portal de pacientes y los servicios clínicos contratados durante la prestación del servicio. Las categorías comprenden identificación, contacto, citas, pagos y datos sensibles del expediente clínico. Las personas titulares son pacientes, representantes y profesionales de la clínica.",
      "Instrucciones. El encargado tratará los datos exclusivamente conforme a las instrucciones documentadas del responsable y a la normativa aplicable. El responsable decide las finalidades, informa a los titulares, acredita las bases del tratamiento y atiende las solicitudes de derechos. El encargado le prestará asistencia.",
      "Confidencialidad y seguridad. El encargado limitará el acceso al personal autorizado sujeto a confidencialidad, mantendrá medidas administrativas, técnicas y físicas proporcionales al riesgo e informará al responsable sin demora de vulneraciones que afecten sus datos, con datos suficientes para que pueda atenderlas.",
      "Subencargo. El encargado informará al responsable sobre los subencargados y sus cambios para obtener la autorización aplicable. Exigirá obligaciones equivalentes de protección y seguirá respondiendo frente al responsable. Sólo comunicará datos conforme a las instrucciones, a la autorización aplicable o por mandato legal.",
      "Finalización y verificación. Al terminar los servicios, el encargado facilitará al responsable la recuperación de los datos y los devolverá o eliminará según instrucciones, salvo obligaciones legales de conservación. Pondrá a disposición del responsable información razonable para verificar el cumplimiento.",
      `Comunicaciones. El responsable puede documentar instrucciones y reportar incidencias en ${LEGAL_ENTITY.email}. La aceptación por el titular de la cuenta propietaria vincula a la clínica en los términos en que tenga facultades para representarla.`,
    ],
  },
];

export const CURRENT_PROCESSOR_RELEASE = PROCESSOR_RELEASES.at(-1)!;
export const PROCESSOR_VERSION = CURRENT_PROCESSOR_RELEASE.version;

export function processorDocument(clinicName: string, release = CURRENT_PROCESSOR_RELEASE) {
  return [
    "Contrato de encargo de tratamiento de datos personales",
    `Versión ${release.version}`,
    ...release.body(clinicName),
  ].join("\n\n");
}

export function processorGraceDays() {
  return Number(env.PROCESSOR_AGREEMENT_GRACE_DAYS ?? 30);
}

/**
 * Clinics that existed before a release keep working for the grace period; clinics created
 * after it must accept before using gated clinical features.
 */
export function processorAccess(
  acceptedVersion: string | null,
  clinicCreatedAt: Date,
  now: Date,
  graceDays: number,
  release: Pick<ProcessorRelease, "version" | "releasedAt"> = CURRENT_PROCESSOR_RELEASE,
) {
  const accepted = acceptedVersion === release.version;
  const graceUntil = clinicCreatedAt < release.releasedAt ? plusCalendarDays(release.releasedAt, graceDays) : null;
  return { accepted, graceUntil, allowed: accepted || (graceUntil !== null && now < graceUntil) };
}

export async function getProcessorAccess(db: Pick<PrismaClient, "clinic" | "clinicProcessorAcceptance">, clinicId: string) {
  const [clinic, acceptance] = await Promise.all([
    db.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { createdAt: true } }),
    db.clinicProcessorAcceptance.findUnique({
      where: { clinicId_version: { clinicId, version: PROCESSOR_VERSION } },
      select: { version: true, acceptedAt: true },
    }),
  ]);
  return {
    ...processorAccess(acceptance?.version ?? null, clinic.createdAt, new Date(), processorGraceDays()),
    acceptedAt: acceptance?.acceptedAt ?? null,
  };
}

export const PROCESSOR_REQUIRED_MESSAGE =
  "El propietario debe aceptar el contrato de encargo vigente en Privacidad y datos.";

/** Call before new clinical features. Throws PRECONDITION_FAILED once the grace period ends. */
export async function requireProcessorAgreement(db: Pick<PrismaClient, "clinic" | "clinicProcessorAcceptance">, clinicId: string) {
  if (!(await getProcessorAccess(db, clinicId)).allowed) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: PROCESSOR_REQUIRED_MESSAGE });
  }
}
