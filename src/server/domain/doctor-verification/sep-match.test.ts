import { describe, expect, it } from "vitest";
import {
  matchesSepName, matchesSepProfession, normalizeCredential, normalizePersonName,
} from "./sep-match";

const record = { givenNames: "MARÍA JOSÉ", firstSurname: "PÉREZ", secondSurname: "LÓPEZ" };

describe("normalización", () => {
  it("quita acentos, signos y unifica mayúsculas y espacios", () => {
    expect(normalizeCredential("  María-José  Pérez ")).toBe("MARIA JOSE PEREZ");
    expect(normalizeCredential("Núñez")).toBe("NUNEZ");
  });

  it("quita títulos al inicio sin vaciar el nombre", () => {
    expect(normalizePersonName("Dra. María José Pérez")).toBe("MARIA JOSE PEREZ");
    expect(normalizePersonName("Dr")).toBe("DR");
  });
});

describe("matchesSepName", () => {
  it.each([
    "María José Pérez López",
    "MARIA JOSE PEREZ LOPEZ",
    "Dra. María José Pérez López",
    "María José López Pérez",
    "Pérez López María José",
  ])("coincide: %s", (name) => {
    expect(matchesSepName(name, record)).toBe(true);
  });

  it.each([
    "María Pérez López",
    "María José Pérez",
    "José María Pérez López",
    "María José Pérez López Ruiz",
  ])("no coincide: %s", (name) => {
    expect(matchesSepName(name, record)).toBe(false);
  });

  it("admite un solo apellido cuando el registro sólo tiene uno", () => {
    expect(matchesSepName("Juan Carlos Núñez", { givenNames: "JUAN CARLOS", firstSurname: "NÚÑEZ", secondSurname: "" })).toBe(true);
  });

  it("no verifica registros sin apellidos", () => {
    expect(matchesSepName("Juan", { givenNames: "JUAN", firstSurname: "", secondSurname: "" })).toBe(false);
  });
});

describe("matchesSepProfession", () => {
  it("equipara las denominaciones de medicina general", () => {
    expect(matchesSepProfession("Medicina general", "MÉDICO CIRUJANO")).toBe(true);
    expect(matchesSepProfession("Médico cirujano y partero", "LICENCIATURA EN MEDICINA")).toBe(true);
  });

  it("reconoce la especialidad registrada", () => {
    expect(matchesSepProfession("Cardiología", "ESPECIALIDAD EN CARDIOLOGÍA")).toBe(true);
    expect(matchesSepProfession("Pediatría", "ESPECIALIDAD MÉDICA EN PEDIATRÍA")).toBe(true);
    expect(matchesSepProfession("cardiologia", "ESPECIALIDAD EN CARDIOLOGÍA")).toBe(true);
    expect(matchesSepProfession("medicina-general", "MÉDICO CIRUJANO")).toBe(true);
  });

  it("marca diferencias como parciales", () => {
    expect(matchesSepProfession("Cardiología", "MÉDICO CIRUJANO")).toBe(false);
    expect(matchesSepProfession("Medicina general", "LICENCIATURA EN ENFERMERÍA")).toBe(false);
    expect(matchesSepProfession("", "MÉDICO CIRUJANO")).toBe(false);
  });
});
