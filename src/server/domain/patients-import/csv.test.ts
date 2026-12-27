import { describe, expect, it } from "vitest";
import { maxImportRows, parseCsv, validatePatientCsv } from "./csv";
import { classifyPatientRows } from "./deduplication";

describe("patient CSV", () => {
  it("supports BOM, UTF-8, escaped quotes, commas, quoted newlines and real line numbers", () => {
    const source =
      '\uFEFFNombre,Teléfono,Notas\r\n"Pérez, María","55 1234 5678","Dijo ""sí"".\r\nSegunda línea"\r\nJosé,81 1234 5678,';
    expect(parseCsv(source).map(({ row }) => row)).toEqual([1, 2, 4]);
    expect(validatePatientCsv(source)[0]).toMatchObject({
      name: "Pérez, María",
      phone: "+525512345678",
      notes: 'Dijo "sí".\nSegunda línea',
      errors: [],
    });
  });

  it("accepts aliases in English and Spanish, separator semicolon and both birth date formats", () => {
    const source =
      "First Name;Apellido;Email Address;Fecha de Nacimiento;Gender\nAna;Núñez;ANA@EXAMPLE.COM;29/02/2000;female\nLeo;Díaz;leo@example.com;1999-01-05;male";
    const rows = validatePatientCsv(source, new Date("2026-06-01"));
    expect(rows[0]).toMatchObject({
      name: "Ana Núñez",
      email: "ana@example.com",
      birthDate: new Date("2000-02-29T12:00:00Z"),
      gender: "femenino",
      errors: [],
    });
    expect(rows[1]?.birthDate).toEqual(new Date("1999-01-05T12:00:00Z"));
  });

  it("identifies validation and malformed CSV errors per row", () => {
    const source =
      'Nombre,Phone,Email,DOB\nA,abc,wrong,31/02/2000\nLuis,,,\nJuan,5511111111\nRita,5522222222,"sin cierre';
    const rows = validatePatientCsv(source);
    expect(rows.map(({ row }) => row)).toEqual([2, 3, 4, 5]);
    expect(rows[0]?.errors).toHaveLength(4);
    expect(rows[1]?.errors).toContain("Indica un teléfono o un correo.");
    expect(rows[2]?.errors).toContain(
      "La cantidad de columnas no coincide con el encabezado.",
    );
    expect(rows[3]?.errors).toContain("Falta cerrar un campo entre comillas.");
  });

  it("requires recognized headers and enforces the row limit", () => {
    expect(() => validatePatientCsv("foo,bar\n1,2")).toThrow(
      /columna de nombre/,
    );
    expect(() =>
      validatePatientCsv(
        "Nombre,Correo,Email\nAna,a@example.com,b@example.com",
      ),
    ).toThrow(/repetido/);
    expect(() =>
      validatePatientCsv(
        "name,phone\n" + "Ana,5511111111\n".repeat(maxImportRows + 1),
      ),
    ).toThrow(/límite/);
    expect(
      validatePatientCsv(
        "name,phone\n" + "Ana,5511111111\n".repeat(maxImportRows),
      ),
    ).toHaveLength(maxImportRows);
  });
});

describe("patient CSV deduplication", () => {
  it("matches canonical phones and lowercased emails in the clinic and in the file", () => {
    const rows = validatePatientCsv(
      [
        "Nombre,Teléfono,Correo",
        "Ana,5511111111,a@example.com",
        "Bruno,,B@example.com",
        "Celia,5533333333,c@example.com",
        "Daniel,+52 (55) 3333 3333,d@example.com",
        "Elena,,C@example.com",
        "Fede,,reservado@example.com",
      ].join("\n"),
    );
    const classified = classifyPatientRows(
      rows,
      [
        { phone: "+52 1 55 1111 1111", email: "existing@example.com" },
        { phone: null, email: "b@EXAMPLE.com" },
      ],
      new Set(["reservado@example.com"]),
    );
    expect(classified.map(({ errors }) => errors)).toEqual([
      ["Teléfono duplicado en el consultorio."],
      ["Correo duplicado en el consultorio."],
      [],
      ["Teléfono duplicado en el archivo (fila 4)."],
      ["Correo duplicado en el archivo (fila 4)."],
      ["Este correo no está disponible para el alta."],
    ]);
  });

  it("allows a valid row to reuse contact information from an invalid row", () => {
    const rows = validatePatientCsv(
      "name,phone,email\nA,5511111111,\nAna,5511111111,",
    );
    const classified = classifyPatientRows(rows, [], new Set());
    expect(classified[0]?.errors).toContain("Nombre inválido.");
    expect(classified[1]?.errors).toEqual([]);
  });
});
