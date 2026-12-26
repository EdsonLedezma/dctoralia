import { describe, expect, it, vi } from "vitest";
import current from "./fixtures/current.json";
import legacy from "./fixtures/legacy.json";
import { createSepRegistry, parseSepLookup } from "./registry";

describe("parseSepLookup", () => {
  it("lee el formato actual y descarta campos que no se guardan", () => {
    expect(parseSepLookup(current, "12345678")).toEqual({
      license: "12345678",
      givenNames: "MARÍA JOSÉ",
      firstSurname: "PÉREZ",
      secondSurname: "LÓPEZ",
      profession: "MÉDICO CIRUJANO",
    });
  });

  it("lee el formato histórico con items y cédula numérica", () => {
    expect(parseSepLookup(legacy, "7654321")).toMatchObject({
      givenNames: "JUAN CARLOS",
      firstSurname: "NÚÑEZ",
      secondSurname: "",
      profession: "ESPECIALIDAD EN CARDIOLOGÍA",
    });
  });

  it("devuelve null si la cédula no aparece", () => {
    expect(parseSepLookup(legacy, "1")).toBeNull();
    expect(parseSepLookup({ items: [] }, "1")).toBeNull();
  });

  it("rechaza respuestas ambiguas o malformadas", () => {
    expect(() => parseSepLookup([...current, ...current], "12345678")).toThrow("ambiguo");
    expect(() => parseSepLookup([{ cedula: "1" }], "1")).toThrow();
    expect(() => parseSepLookup("<html>captcha</html>", "1")).toThrow();
  });
});

describe("createSepRegistry", () => {
  it("exige HTTPS sin credenciales en la URL", () => {
    expect(() => createSepRegistry("http://sep.example")).toThrow();
    expect(() => createSepRegistry("https://user:pass@sep.example")).toThrow();
  });

  it("consulta con token y trata 404 como sin resultados", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json(current))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    const registry = createSepRegistry("https://sep.example/lookup", "secreto", request);

    await expect(registry.lookup("12345678")).resolves.toMatchObject({ profession: "MÉDICO CIRUJANO" });
    const [, init] = request.mock.calls[0] as [URL, RequestInit];
    expect(init.headers).toMatchObject({ Authorization: "Bearer secreto" });
    expect(init.body).toBe(JSON.stringify({ numCedula: "12345678" }));
    await expect(registry.lookup("12345678")).resolves.toBeNull();
    await expect(registry.lookup("12345678")).rejects.toThrow("no disponible");
  });
});
