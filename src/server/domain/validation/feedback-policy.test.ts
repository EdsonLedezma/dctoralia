import { describe, expect, it } from "vitest";
import {
  validationFeedbackInput,
  validationFeedbackListInput,
  validationWindow,
} from "./feedback-policy";

describe("validation feedback policy", () => {
  it("closes the temporary window at the configured instant", () => {
    expect(
      validationWindow(
        "true",
        "2026-11-22T05:59:59Z",
        new Date("2026-11-22T05:59:58Z"),
      ).enabled,
    ).toBe(true);
    expect(
      validationWindow(
        "true",
        "2026-11-22T05:59:59Z",
        new Date("2026-11-22T05:59:59Z"),
      ).enabled,
    ).toBe(false);
    expect(
      validationWindow(
        "false",
        "2026-11-22T05:59:59Z",
        new Date("2026-11-14T00:00:00Z"),
      ).enabled,
    ).toBe(false);
  });
  it("stays open without a closing instant unless disabled", () => {
    expect(validationWindow("true", undefined)).toEqual({
      enabled: true,
      closesAt: null,
    });
    expect(validationWindow("false", undefined).enabled).toBe(false);
  });
  it("fails closed on invalid expiry and rejects empty or excessive text", () => {
    expect(validationWindow("true", "invalid").enabled).toBe(false);
    expect(validationFeedbackInput.safeParse({ body: "  " }).success).toBe(
      false,
    );
    expect(
      validationFeedbackInput.safeParse({ body: "a".repeat(2001) }).success,
    ).toBe(false);
    expect(
      validationFeedbackInput.parse({ body: "  Falta una acción  " }).body,
    ).toBe("Falta una acción");
  });
  it("accepts the paging params sent by useInfiniteQuery", () => {
    expect(
      validationFeedbackListInput.safeParse({ direction: "forward" }).success,
    ).toBe(true);
    expect(
      validationFeedbackListInput.safeParse({
        cursor: "ckz7q3b0e0000qzl8e1a2b3c4",
        direction: "forward",
      }).success,
    ).toBe(true);
    expect(validationFeedbackListInput.safeParse({ other: 1 }).success).toBe(
      false,
    );
  });
});
