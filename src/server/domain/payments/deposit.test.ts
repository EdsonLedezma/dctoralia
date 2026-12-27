import { describe, expect, it } from "vitest";
import { depositAmount, refundAllowed } from "./deposit";

describe("anticipo de reserva", () => {
  it("usa centavos, redondea porcentajes y limita el anticipo al precio", () => {
    expect(depositAmount(20_002, "PERCENTAGE", 25)).toBe(5_001);
    expect(depositAmount(15_000, "FIXED", 20_000)).toBe(15_000);
    expect(depositAmount(15_000, "FIXED", 2_000)).toBe(2_000);
    expect(depositAmount(15_000, "DISABLED", 2_000)).toBe(0);
    expect(depositAmount(0, "PERCENTAGE", 50)).toBe(0);
  });

  it("reembolsa al llegar al límite de aviso, incluida la política de cero horas", () => {
    const start = new Date("2026-12-25T18:00:00Z");
    expect(refundAllowed(start, 24, new Date("2026-12-24T18:00:00Z"))).toBe(
      true,
    );
    expect(refundAllowed(start, 24, new Date("2026-12-24T18:00:00.001Z"))).toBe(
      false,
    );
    expect(refundAllowed(start, 0, start)).toBe(true);
    expect(refundAllowed(start, 0, new Date("2026-12-25T18:01:00Z"))).toBe(
      false,
    );
  });
});
