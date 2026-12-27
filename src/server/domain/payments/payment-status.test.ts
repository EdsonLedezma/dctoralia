import { describe, expect, it } from "vitest";
import { parsePaymentAmount, paymentSummary } from "./payment-status";

describe("appointment payment summary", () => {
  it("keeps unpaid, partial and paid amounts in cents", () => {
    expect(paymentSummary(100_000, [])).toMatchObject({
      status: "PENDING",
      paidCents: 0,
      balanceCents: 100_000,
    });
    expect(paymentSummary(100_000, [{ amountCents: 25_025 }])).toMatchObject({
      status: "PARTIAL",
      paidCents: 25_025,
      balanceCents: 74_975,
    });
    expect(
      paymentSummary(100_000, [
        { amountCents: 25_025 },
        { amountCents: 74_975 },
      ]),
    ).toMatchObject({
      status: "PAID",
      paidCents: 100_000,
      balanceCents: 0,
    });
  });

  it("excludes voided payments and never reports a negative balance", () => {
    expect(
      paymentSummary(10_000, [{ amountCents: 10_000, voidedAt: new Date() }])
        .status,
    ).toBe("PENDING");
    expect(paymentSummary(0, []).status).toBe("PAID");
    expect(paymentSummary(10_000, [{ amountCents: 12_500 }])).toMatchObject({
      status: "PAID",
      paidCents: 12_500,
      balanceCents: 0,
    });
  });

  it("parses exact cents without floating-point arithmetic", () => {
    expect(parsePaymentAmount(" 10,09 ")).toBe(1_009);
    expect(parsePaymentAmount("1.2")).toBe(120);
    expect(parsePaymentAmount("21474836.47")).toBe(2_147_483_647);
    for (const value of ["21474836.48", "-1", "0", "1.005", "12e3", ""]) {
      expect(parsePaymentAmount(value)).toBeNull();
    }
  });
});
