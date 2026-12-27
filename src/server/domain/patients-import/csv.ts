import { z } from "zod";

export const maxImportRows = 5_000;
export const maxImportBytes = 2_000_000;

type CsvRecord = { row: number; cells: string[]; error?: string };

export class PatientCsvError extends Error {}

function delimiterFor(text: string) {
  let quoted = false;
  let commas = 0;
  let semicolons = 0;
  for (const character of text) {
    if (character === '"') quoted = !quoted;
    if (quoted) continue;
    if (character === "\r" || character === "\n") break;
    if (character === ",") commas++;
    if (character === ";") semicolons++;
  }
  return semicolons > commas ? ";" : ",";
}

export function parseCsv(source: string): CsvRecord[] {
  const text = source.replace(/^\uFEFF/, "");
  const delimiter = delimiterFor(text);
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = "";
  let line = 1;
  let row = 1;
  let state: "unquoted" | "quoted" | "closed" = "unquoted";
  let error: string | undefined;

  function finishRow() {
    cells.push(cell);
    if (error || cells.some((value) => value.trim()))
      records.push({ row, cells, error });
    if (records.length > maxImportRows + 1) {
      throw new PatientCsvError(
        `El archivo supera el límite de ${maxImportRows} pacientes.`,
      );
    }
    cells = [];
    cell = "";
    state = "unquoted";
    error = undefined;
  }

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    const newline = character === "\r" || character === "\n";
    if (newline && character === "\r" && text[index + 1] === "\n") index++;

    if (state === "quoted") {
      if (character === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index++;
        } else {
          state = "closed";
        }
      } else {
        cell += newline ? "\n" : character;
      }
      if (newline) line++;
      continue;
    }

    if (newline) {
      finishRow();
      row = ++line;
    } else if (character === delimiter) {
      cells.push(cell);
      cell = "";
      state = "unquoted";
    } else if (character === '"' && state === "unquoted" && !cell) {
      state = "quoted";
    } else if (state === "closed" || character === '"') {
      error = "Revisa las comillas de esta fila.";
    } else {
      cell += character;
    }
  }

  if (state === "quoted") error = "Falta cerrar un campo entre comillas.";
  finishRow();
  return records;
}

const normalizeHeader = (value: string) =>
  value
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

const aliases = {
  name: [
    "nombre",
    "nombres",
    "nombrecompleto",
    "paciente",
    "name",
    "fullname",
    "patientname",
    "firstname",
    "givenname",
  ],
  lastName: ["apellido", "apellidos", "lastname", "surname", "familyname"],
  phone: [
    "telefono",
    "celular",
    "movil",
    "numerodetelefono",
    "phone",
    "phonenumber",
    "mobile",
    "cellphone",
  ],
  email: ["correo", "correoelectronico", "email", "emailaddress", "mail"],
  birthDate: [
    "fechadenacimiento",
    "fechanacimiento",
    "nacimiento",
    "birthdate",
    "dateofbirth",
    "dob",
  ],
  gender: ["sexo", "genero", "sex", "gender"],
  notes: [
    "notas",
    "observaciones",
    "comentarios",
    "notes",
    "comments",
    "remarks",
  ],
};

export function normalizePatientPhone(value: string) {
  const compact = value.replace(/[\s().-]/g, "").replace(/^00/, "+");
  if (/^[0-9]{10}$/.test(compact)) return `+52${compact}`;
  if (/^521[0-9]{10}$/.test(compact.replace(/^\+/, ""))) {
    return `+52${compact.slice(-10)}`;
  }
  if (/^52[0-9]{10}$/.test(compact)) return `+${compact}`;
  return /^\+[1-9][0-9]{7,14}$/.test(compact) ? compact : null;
}

function birthDateFrom(value: string, now: Date) {
  const localDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const key = localDate
    ? `${localDate[3]}-${localDate[2]?.padStart(2, "0")}-${localDate[1]?.padStart(2, "0")}`
    : value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const date = new Date(`${key}T12:00:00Z`);
  return key >= "1900-01-01" &&
    key <= now.toISOString().slice(0, 10) &&
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === key
    ? date
    : null;
}

const stringWithin = (min: number, max: number) => z.string().min(min).max(max);
const emailSchema = z.string().max(254).email();
const fieldNames = {
  name: "Nombre",
  phone: "Teléfono",
  email: "Correo",
  birthDate: "Fecha de nacimiento",
  gender: "Sexo",
  notes: "Notas",
};

function normalizeGender(value: string) {
  const code = normalizeHeader(value);
  if (["m", "masculino", "h", "hombre", "male", "man"].includes(code))
    return "masculino";
  if (["f", "femenino", "mujer", "female", "woman"].includes(code))
    return "femenino";
  if (["otro", "otra", "other", "nobinario", "nonbinary", "x"].includes(code))
    return "otro";
  return value;
}

export type PatientCsvRow = {
  row: number;
  name: string;
  phone: string | null;
  email: string | null;
  birthDate: Date | null;
  gender: string | null;
  notes: string | null;
  errors: string[];
};

export function validatePatientCsv(
  text: string,
  now = new Date(),
): PatientCsvRow[] {
  const [header, ...records] = parseCsv(text);
  if (!header) throw new PatientCsvError("El archivo está vacío.");
  if (header.error)
    throw new PatientCsvError(`Fila ${header.row}. ${header.error}`);

  const columns = new Map<string, number>();
  header.cells.forEach((cell, index) => {
    const key = normalizeHeader(cell);
    const field = Object.entries(aliases).find(([, names]) =>
      names.includes(key),
    )?.[0];
    if (!field) return;
    if (columns.has(field))
      throw new PatientCsvError(`El encabezado «${cell}» está repetido.`);
    columns.set(field, index);
  });
  if (
    !columns.has("name") ||
    (!columns.has("phone") && !columns.has("email"))
  ) {
    throw new PatientCsvError(
      "Incluye una columna de nombre y al menos una de teléfono o correo.",
    );
  }
  if (!records.length)
    throw new PatientCsvError("El archivo no contiene filas de pacientes.");

  return records.map(({ row, cells, error }) => {
    const get = (field: keyof typeof aliases) =>
      cells[columns.get(field) ?? -1]?.trim() ?? "";
    const name = [get("name"), get("lastName")].filter(Boolean).join(" ");
    const rawPhone = get("phone");
    const rawBirthDate = get("birthDate");
    const phone = rawPhone ? normalizePatientPhone(rawPhone) : null;
    const email = get("email").toLowerCase() || null;
    const birthDate = rawBirthDate ? birthDateFrom(rawBirthDate, now) : null;
    const gender = get("gender");
    const notes = get("notes");
    const errors: string[] = [];
    if (error) errors.push(error);
    if (cells.length !== header.cells.length)
      errors.push("La cantidad de columnas no coincide con el encabezado.");
    if (cells.some((value) => value.includes("\0")))
      errors.push("La fila contiene caracteres nulos.");
    const invalid = {
      name: !stringWithin(2, 160).safeParse(name).success,
      phone: !!rawPhone && !phone,
      email: !!email && !emailSchema.safeParse(email).success,
      birthDate: !!rawBirthDate && !birthDate,
      gender: gender.length > 80,
      notes: notes.length > 4_000,
    };
    for (const field of Object.keys(invalid) as (keyof typeof invalid)[]) {
      if (invalid[field]) errors.push(`${fieldNames[field]} inválido.`);
    }
    if (!rawPhone && !email) errors.push("Indica un teléfono o un correo.");
    return {
      row,
      name,
      phone,
      email,
      birthDate,
      gender: gender ? normalizeGender(gender) : null,
      notes: notes || null,
      errors,
    };
  });
}
