export type BookingContact = {
  name: string;
  phone: string;
  email: string;
  symptoms: string;
  consent: boolean;
};
export type BookingField = keyof BookingContact;
export type BookingErrors = Partial<Record<BookingField, string>>;

/** On-screen order: the first field with an error receives the focus. */
export const bookingFieldIds: ReadonlyArray<readonly [BookingField, string]> = [
  ["name", "booking-name"],
  ["phone", "booking-phone"],
  ["email", "booking-email"],
  ["symptoms", "symptoms"],
  ["consent", "booking-consent"],
];

/** The server validates again; these messages tell the patient what to fix. */
export function bookingErrors(
  value: BookingContact,
  { knownPatient }: { knownPatient: boolean },
): BookingErrors {
  const errors: BookingErrors = {};
  if (!knownPatient) {
    const digits = value.phone.replace(/\D/g, "").length;
    if (value.name.trim().length < 2) errors.name = "Escribe tu nombre.";
    if (digits < 10 || digits > 15)
      errors.phone = "Escribe los 10 dígitos de tu teléfono.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email.trim()))
      errors.email = "Escribe un correo válido, como nombre@correo.com.";
    if (!value.consent)
      errors.consent = "Actívalo para recibir la confirmación de tu cita.";
  }
  if (value.symptoms.trim().length < 3)
    errors.symptoms = "Cuéntale al médico el motivo de tu consulta.";
  return errors;
}
