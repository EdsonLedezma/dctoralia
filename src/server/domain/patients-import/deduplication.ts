import { normalizePatientPhone, type PatientCsvRow } from "./csv";

export type PatientContact = { phone: string | null; email: string | null };

export function classifyPatientRows(
  rows: PatientCsvRow[],
  existing: PatientContact[],
) {
  const clinicPhones = new Set(
    existing.map(({ phone }) => phone && normalizePatientPhone(phone)),
  );
  const clinicEmails = new Set(
    existing.map(({ email }) => email?.trim().toLowerCase()),
  );
  const filePhones = new Map<string, number>();
  const fileEmails = new Map<string, number>();

  return rows.map((row) => {
    if (row.errors.length) return row;
    const { phone, email } = row;
    const errors: string[] = [];
    const samePhone = phone && filePhones.get(phone);
    const sameEmail = email && fileEmails.get(email);
    if (phone && clinicPhones.has(phone))
      errors.push("Teléfono duplicado en el consultorio.");
    if (email && clinicEmails.has(email))
      errors.push("Correo duplicado en el consultorio.");
    if (samePhone)
      errors.push(`Teléfono duplicado en el archivo (fila ${samePhone}).`);
    if (sameEmail)
      errors.push(`Correo duplicado en el archivo (fila ${sameEmail}).`);

    if (!errors.length) {
      if (phone) filePhones.set(phone, row.row);
      if (email) fileEmails.set(email, row.row);
    }
    return { ...row, errors };
  });
}
