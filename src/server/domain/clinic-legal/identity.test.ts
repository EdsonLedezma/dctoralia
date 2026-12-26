import { describe, expect, it, vi } from "vitest";

vi.mock("~/env", () => ({ env: {} }));
vi.mock("@sentdm/sentdm", () => ({ default: class {} }));

import { arcoDigest, newArcoCode, requestIp, validArcoCode } from "./identity";

describe("verificación de identidad ARCO", () => {
  it("genera códigos de seis dígitos", () => {
    for (let index = 0; index < 50; index++) expect(newArcoCode()).toMatch(/^\d{6}$/);
  });

  it("valida el código ligado al reto", () => {
    const hash = arcoDigest("s".repeat(32), "reto-1", "123456");
    expect(validArcoCode("s".repeat(32), "reto-1", "123456", hash)).toBe(true);
    expect(validArcoCode("s".repeat(32), "reto-1", "654321", hash)).toBe(false);
    expect(validArcoCode("s".repeat(32), "reto-2", "123456", hash)).toBe(false);
  });

  it("toma la IP del proxy de confianza y descarta valores inválidos", () => {
    expect(requestIp(new Headers({ "x-forwarded-for": "1.1.1.1, 203.0.113.9" }))).toBe("203.0.113.9");
    expect(requestIp(new Headers({ "x-vercel-forwarded-for": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(requestIp(new Headers({ "x-forwarded-for": "nope" }))).toBeNull();
  });
});
