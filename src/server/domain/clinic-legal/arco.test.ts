import { describe, expect, it, vi } from "vitest";

vi.mock("~/env", () => ({ env: { ARCO_EXTRA_NONBUSINESS_DATES: "2027-01-04, 2027-01-05" } }));

import { arcoResponseDue, arcoTransition, extraNonbusinessDates, retentionNotice } from "./arco";

const now = new Date("2026-12-23T18:00:00Z");
const base = { now, timeZone: "America/Mexico_City", extras: [] };
const iso = (date: Date | null | undefined) => date?.toISOString().slice(0, 10);

describe("plazos ARCO", () => {
  it("fija la respuesta a 20 días hábiles en la zona del consultorio", () => {
    expect(iso(arcoResponseDue(now, "America/Mexico_City", []))).toBe("2027-01-22");
    // 00:30 del 24 en UTC sigue siendo 23 de diciembre en Ciudad de México.
    expect(iso(arcoResponseDue(new Date("2026-12-24T00:30:00Z"), "America/Mexico_City", []))).toBe("2027-01-22");
  });

  it("lee días inhábiles adicionales de la configuración", () => {
    expect(extraNonbusinessDates()).toEqual(["2027-01-04", "2027-01-05"]);
    expect(iso(arcoResponseDue(now, "America/Mexico_City"))).toBe("2027-01-26");
  });
});

describe("arcoTransition", () => {
  it("permite revisar sin respuesta", () => {
    expect(arcoTransition({ ...base, current: "RECEIVED", next: "IN_REVIEW", right: "ACCESS" }))
      .toEqual({ status: "IN_REVIEW" });
  });

  it("exige registrar la respuesta al decidir", () => {
    expect(() => arcoTransition({ ...base, current: "IN_REVIEW", next: "DENIED", right: "OPPOSITION", response: "  " }))
      .toThrow("Registra la respuesta");
  });

  it("al aprobar fija 15 días hábiles para hacerla efectiva", () => {
    const change = arcoTransition({ ...base, current: "IN_REVIEW", next: "APPROVED", right: "RECTIFICATION", response: "Corregimos tu domicilio." });
    expect(change).toMatchObject({ status: "APPROVED", respondedAt: now, response: "Corregimos tu domicilio." });
    expect(iso(change.fulfillDueAt)).toBe("2027-01-15");
  });

  it("una negativa no tiene plazo de cumplimiento", () => {
    const change = arcoTransition({ ...base, current: "RECEIVED", next: "DENIED", right: "ACCESS", response: "No acreditó identidad." });
    expect(change.fulfillDueAt).toBeNull();
  });

  it("la cancelación explica la conservación del expediente en vez de borrar", () => {
    const change = arcoTransition({ ...base, current: "IN_REVIEW", next: "APPROVED", right: "CANCELLATION", response: "Bloqueamos tus datos de contacto." });
    expect(change.response).toContain("NOM-004-SSA3-2012");
    expect(change.response).toContain(retentionNotice);
    const denied = arcoTransition({ ...base, current: "IN_REVIEW", next: "DENIED", right: "CANCELLATION", response: "Debemos conservar el expediente." });
    expect(denied.response).toContain("cinco años");
  });

  it("marca el cumplimiento sólo después de aprobar", () => {
    expect(arcoTransition({ ...base, current: "APPROVED", next: "FULFILLED", right: "ACCESS" }))
      .toEqual({ status: "FULFILLED", fulfilledAt: now });
    expect(() => arcoTransition({ ...base, current: "IN_REVIEW", next: "FULFILLED", right: "ACCESS" })).toThrow();
  });

  it.each([
    ["DENIED", "APPROVED"], ["FULFILLED", "IN_REVIEW"], ["APPROVED", "DENIED"], ["IN_REVIEW", "IN_REVIEW"],
  ] as const)("rechaza %s → %s", (current, next) => {
    expect(() => arcoTransition({ ...base, current, next, right: "ACCESS", response: "x" })).toThrow("ya cambió");
  });
});
