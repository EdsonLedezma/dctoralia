import { describe, expect, it } from "vitest";
import { bookingErrors, bookingFieldIds } from "./booking-contact";

const complete = {
  name: "Ana Ríos",
  phone: "614 555 00 00",
  email: "ana@correo.mx",
  symptoms: "Revisión",
  consent: true,
};
const empty = { name: "", phone: "", email: "", symptoms: "", consent: false };

describe("booking field errors", () => {
  it("accepts a complete visitor form", () => {
    expect(bookingErrors(complete, { knownPatient: false })).toEqual({});
  });
  it("reports every missing field, and each one has a place to focus", () => {
    const errors = bookingErrors(empty, { knownPatient: false });
    expect(Object.keys(errors).sort()).toEqual(
      bookingFieldIds.map(([field]) => field).sort(),
    );
  });
  it("only asks a signed-in patient for the reason", () => {
    expect(Object.keys(bookingErrors(empty, { knownPatient: true }))).toEqual([
      "symptoms",
    ]);
  });
  it.each(["55 1234", "1234567890123456"])("rejects the phone %s", (phone) => {
    expect(
      bookingErrors({ ...complete, phone }, { knownPatient: false }).phone,
    ).toBeTruthy();
  });
});
