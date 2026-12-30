import { describe, expect, it } from "vitest";

import {
  SUBSCRIPTION_PLANS,
  calculateMessagingOverageMxn,
  canAddDoctor,
  canAddLocation,
  getSubscriptionPlan,
  hasWorkspaceAccess,
  trialEndFrom,
  trialState,
  resolveSubscriptionEntitlements,
} from "./subscription-plan";

describe("subscription plan catalog", () => {
  it("keeps Pro for a single independent doctor", () => {
    const plan = getSubscriptionPlan("PRO");

    expect(plan.workspaceMode).toBe("SOLO_PRACTICE");
    expect(plan.maxDoctors).toBe(1);
    expect(plan.monthlyPriceMxn).toBe(800);
    expect(plan.includedMessagingMxn).toBe(150);
  });

  it("offers Agentic IA for one doctor at 1,200 MXN per month", () => {
    const plan = getSubscriptionPlan("AGENTIC");

    expect(plan.label).toBe("Agentic IA");
    expect(plan.monthlyPriceMxn).toBe(1200);
    expect(plan.maxDoctors).toBe(1);
    expect(plan.maxLocations).toBe(1);
  });

  it("allows Enterprise and Custom to grow as workspaces", () => {
    // Enterprise incluye 3 doctores; los demás se contratan como asientos.
    expect(canAddDoctor(SUBSCRIPTION_PLANS.ENTERPRISE, 2)).toBe(true);
    expect(canAddDoctor(SUBSCRIPTION_PLANS.ENTERPRISE, 3)).toBe(false);
    expect(canAddLocation(SUBSCRIPTION_PLANS.ENTERPRISE, 25)).toBe(true);
    expect(canAddDoctor(SUBSCRIPTION_PLANS.CUSTOM, 25)).toBe(true);
    expect(canAddLocation(SUBSCRIPTION_PLANS.CUSTOM, 10)).toBe(true);
    expect(SUBSCRIPTION_PLANS.CUSTOM.customDevelopmentEnabled).toBe(true);
    expect(SUBSCRIPTION_PLANS.CUSTOM.extendedMessagingEnabled).toBe(true);
  });

  it("calculates only the Pro messaging overage", () => {
    expect(calculateMessagingOverageMxn(SUBSCRIPTION_PLANS.PRO, 140, 30)).toBe(
      20,
    );
    expect(calculateMessagingOverageMxn(SUBSCRIPTION_PLANS.PRO, 100, 20)).toBe(
      0,
    );
    expect(
      calculateMessagingOverageMxn(SUBSCRIPTION_PLANS.ENTERPRISE, 100, 20),
    ).toBeNull();
  });

  it("keeps persisted overrides explicit for a contracted workspace", () => {
    const plan = resolveSubscriptionEntitlements({
      plan: "ENTERPRISE",
      doctorSeatCount: 5,
      status: "ACTIVE",
      monthlyPriceMxn: null,
      includedMessagingMxn: 500,
      messagingOverageAllowed: true,
      customDevelopmentEnabled: false,
      extendedMessagingEnabled: true,
    });

    expect(canAddDoctor(plan, 4)).toBe(true);
    expect(canAddDoctor(plan, 5)).toBe(false);
    expect(plan.includedMessagingMxn).toBe(500);
    expect(plan.messagingBilling).toBe("BILLABLE_OVERAGE");
    expect(plan.extendedMessagingEnabled).toBe(true);
    expect(hasWorkspaceAccess("ACTIVE")).toBe(true);
    expect(hasWorkspaceAccess("PAUSED")).toBe(false);
  });

  it("counts the trial days and pauses only a local trial that ended", () => {
    const start = new Date("2027-01-01T12:00:00Z");
    const trial = {
      status: "TRIALING" as const,
      trialEndsAt: trialEndFrom(start),
    };
    const after = (days: number) =>
      trialState(trial, new Date(start.getTime() + days * 86_400_000));
    expect(after(0)).toMatchObject({ status: "TRIALING", trialDaysLeft: 15 });
    expect(after(14.5)).toMatchObject({ status: "TRIALING", trialDaysLeft: 1 });
    expect(after(15)).toEqual({
      status: "PAUSED",
      trialExpired: true,
      trialDaysLeft: 0,
    });
    expect(trialState({ status: "ACTIVE", trialEndsAt: null })).toEqual({
      status: "ACTIVE",
      trialExpired: false,
      trialDaysLeft: null,
    });
  });
});
