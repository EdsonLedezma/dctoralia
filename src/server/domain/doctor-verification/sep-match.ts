import type { SepRecord } from "~/server/integrations/sep/registry";

export function normalizeCredential(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "")
    .toUpperCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const honorifics = new Set(["DR", "DRA", "DOCTOR", "DOCTORA", "MED", "LIC", "MC"]);

/** Removes leading honorifics such as "Dra." that the registry never includes. */
export function normalizePersonName(value: string) {
  const words = normalizeCredential(value).split(" ").filter(Boolean);
  while (words.length > 1 && honorifics.has(words[0]!)) words.shift();
  return words.join(" ");
}

/** Accepts the given-name-first order, swapped surnames and the registry's surname-first order. */
export function matchesSepName(name: string, record: Pick<SepRecord, "givenNames" | "firstSurname" | "secondSurname">) {
  const given = normalizeCredential(record.givenNames);
  const first = normalizeCredential(record.firstSurname);
  const second = normalizeCredential(record.secondSurname);
  if (!given || (!first && !second)) return false;
  const normalized = normalizePersonName(name);
  return [[given, first, second], [given, second, first], [first, second, given]]
    .some((parts) => parts.filter(Boolean).join(" ") === normalized);
}

const generalMedicine = new Set([
  "MEDICINA GENERAL", "MEDICINA", "MEDICO GENERAL", "MEDICO CIRUJANO",
  "MEDICO CIRUJANO Y PARTERO", "LICENCIATURA EN MEDICINA", "LICENCIATURA EN MEDICO CIRUJANO",
]);

export function matchesSepProfession(specialty: string, profession: string) {
  const expected = normalizeCredential(specialty);
  const actual = normalizeCredential(profession);
  if (!expected || !actual) return false;
  return expected === actual ||
    (generalMedicine.has(expected) && generalMedicine.has(actual)) ||
    actual === `ESPECIALIDAD EN ${expected}` ||
    actual === `ESPECIALIDAD MEDICA EN ${expected}`;
}
