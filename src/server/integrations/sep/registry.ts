import { z } from "zod";

/**
 * Registro Nacional de Profesionistas. El portal público no ofrece una API documentada y
 * protege la consulta con captcha, así que el adaptador habla con un servicio autorizado
 * configurado en SEP_CEDULA_LOOKUP_URL que devuelve el mismo JSON que el portal.
 */
export const SEP_REGISTRY = "https://www.cedulaprofesional.sep.gob.mx";
export const SEP_SOURCE = "SEP · Registro Nacional de Profesionistas";

const text = (max: number) => z.string().trim().max(max);
const license = z.union([text(32).min(1), z.number().int().nonnegative()]);

/** Formato actual del portal. */
const currentRow = z.object({
  cedula: license,
  nombre: text(150).min(1),
  primerApellido: text(100).nullish(),
  segundoApellido: text(100).nullish(),
  profesion: text(240).min(1),
});

/** Formato histórico de `buscaCedulaJson.action` (`{ items: [...] }`). */
const legacyRow = z.object({
  idCedula: license,
  nombre: text(150).min(1),
  paterno: text(100).nullish(),
  materno: text(100).nullish(),
  titulo: text(240).min(1),
});

export type SepRecord = {
  license: string;
  givenNames: string;
  firstSurname: string;
  secondSurname: string;
  profession: string;
};

export interface SepRegistry {
  lookup(license: string): Promise<SepRecord | null>;
}

function toRecord(row: unknown): SepRecord {
  const current = currentRow.safeParse(row);
  if (current.success) {
    return {
      license: String(current.data.cedula),
      givenNames: current.data.nombre,
      firstSurname: current.data.primerApellido ?? "",
      secondSurname: current.data.segundoApellido ?? "",
      profession: current.data.profesion,
    };
  }
  const legacy = legacyRow.parse(row);
  return {
    license: String(legacy.idCedula),
    givenNames: legacy.nombre,
    firstSurname: legacy.paterno ?? "",
    secondSurname: legacy.materno ?? "",
    profession: legacy.titulo,
  };
}

/** Throws on malformed or ambiguous payloads so the caller keeps the review manual. */
export function parseSepLookup(payload: unknown, license: string): SepRecord | null {
  const rows = payload && typeof payload === "object" && "items" in payload
    ? (payload as { items: unknown }).items
    : payload;
  const list = z.array(z.unknown()).max(100).parse(Array.isArray(rows) ? rows : [rows]);
  const matches = list.map(toRecord)
    .filter((item) => item.license.toUpperCase() === license.toUpperCase());
  if (!matches.length) return null;
  if (matches.length !== 1) throw new Error("Resultado SEP ambiguo.");
  return matches[0]!;
}

/** Only a service with authorized access to the register should implement this upstream. */
export function createSepRegistry(url: string, token?: string, request: typeof fetch = fetch): SepRegistry {
  const endpoint = new URL(url);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) {
    throw new Error("Configura una URL SEP HTTPS.");
  }
  return {
    async lookup(license) {
      const response = await request(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ numCedula: license }),
        signal: AbortSignal.timeout(3_000),
        redirect: "error",
        cache: "no-store",
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error("Consulta SEP no disponible.");
      return parseSepLookup(await response.json() as unknown, license);
    },
  };
}
