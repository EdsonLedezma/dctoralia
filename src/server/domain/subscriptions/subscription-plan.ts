import type {
  ClinicSubscription,
  SubscriptionPlan,
  SubscriptionStatus,
} from "@prisma/client";

export type WorkspaceMode = "SOLO_PRACTICE" | "WORKSPACE";
export type CustomerProfile = "INDEPENDENT_DOCTOR" | "CLINIC_OR_HOSPITAL";
export type MessagingBilling = "BILLABLE_OVERAGE" | "CONTRACTED";

export type SubscriptionPlanDefinition = {
  code: SubscriptionPlan;
  label: string;
  customerProfile: CustomerProfile;
  workspaceMode: WorkspaceMode;
  monthlyPriceMxn: number | null;
  maxDoctors: number | null;
  maxLocations: number | null;
  includedMessagingMxn: number | null;
  messagingBilling: MessagingBilling;
  customDevelopmentEnabled: boolean;
  extendedMessagingEnabled: boolean;
};

/**
 * Commercial rules live in the domain layer so billing providers and UI
 * surfaces consume the same contract. Prices are expressed in whole MXN;
 * provider adapters can convert them to the smallest currency unit later.
 */
export const SUBSCRIPTION_PLANS = {
  PRO: {
    code: "PRO",
    label: "Básico",
    customerProfile: "INDEPENDENT_DOCTOR",
    workspaceMode: "SOLO_PRACTICE",
    monthlyPriceMxn: 800,
    maxDoctors: 1,
    maxLocations: 1,
    includedMessagingMxn: 150,
    messagingBilling: "BILLABLE_OVERAGE",
    customDevelopmentEnabled: false,
    extendedMessagingEnabled: false,
  },
  AGENTIC: {
    code: "AGENTIC",
    label: "Agentic IA",
    customerProfile: "INDEPENDENT_DOCTOR",
    workspaceMode: "SOLO_PRACTICE",
    monthlyPriceMxn: 1200,
    maxDoctors: 1,
    maxLocations: 1,
    includedMessagingMxn: 150,
    messagingBilling: "BILLABLE_OVERAGE",
    customDevelopmentEnabled: false,
    extendedMessagingEnabled: false,
  },
  ENTERPRISE: {
    code: "ENTERPRISE",
    label: "Enterprise",
    customerProfile: "CLINIC_OR_HOSPITAL",
    workspaceMode: "WORKSPACE",
    monthlyPriceMxn: 2500,
    maxDoctors: 3,
    maxLocations: null,
    includedMessagingMxn: null,
    messagingBilling: "CONTRACTED",
    customDevelopmentEnabled: false,
    extendedMessagingEnabled: false,
  },
  CUSTOM: {
    code: "CUSTOM",
    label: "Custom",
    customerProfile: "CLINIC_OR_HOSPITAL",
    workspaceMode: "WORKSPACE",
    monthlyPriceMxn: null,
    maxDoctors: null,
    maxLocations: null,
    includedMessagingMxn: null,
    messagingBilling: "CONTRACTED",
    customDevelopmentEnabled: true,
    extendedMessagingEnabled: true,
  },
} satisfies Record<SubscriptionPlan, SubscriptionPlanDefinition>;

export function getSubscriptionPlan(
  plan: SubscriptionPlan,
): SubscriptionPlanDefinition {
  return SUBSCRIPTION_PLANS[plan];
}

type SubscriptionSnapshot = Pick<
  ClinicSubscription,
  | "plan"
  | "status"
  | "monthlyPriceMxn"
  | "includedMessagingMxn"
  | "messagingOverageAllowed"
  | "customDevelopmentEnabled"
  | "extendedMessagingEnabled"
  | "doctorSeatCount"
>;

export function resolveSubscriptionEntitlements(
  subscription: SubscriptionSnapshot,
): SubscriptionPlanDefinition {
  const base = getSubscriptionPlan(subscription.plan);

  return {
    ...base,
    maxDoctors:
      subscription.plan === "ENTERPRISE"
        ? Math.max(3, subscription.doctorSeatCount)
        : base.maxDoctors,
    monthlyPriceMxn: subscription.monthlyPriceMxn ?? base.monthlyPriceMxn,
    includedMessagingMxn:
      subscription.includedMessagingMxn ?? base.includedMessagingMxn,
    messagingBilling: subscription.messagingOverageAllowed
      ? "BILLABLE_OVERAGE"
      : base.messagingBilling,
    customDevelopmentEnabled:
      subscription.customDevelopmentEnabled || base.customDevelopmentEnabled,
    extendedMessagingEnabled:
      subscription.extendedMessagingEnabled || base.extendedMessagingEnabled,
  };
}

export const TRIAL_DAYS = 15;

export function trialEndFrom(now: Date): Date {
  return new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60_000);
}

/** A local trial has an end date; once it passes the workspace behaves as unpaid. */
export function effectiveSubscriptionStatus(
  subscription: { status: SubscriptionStatus; trialEndsAt: Date | null },
  now = new Date(),
): SubscriptionStatus {
  return subscription.status === "TRIALING" &&
    subscription.trialEndsAt &&
    subscription.trialEndsAt <= now
    ? "PAUSED"
    : subscription.status;
}

/** What billing shows: the status that applies now and the days left to try. */
export function trialState(
  subscription: { status: SubscriptionStatus; trialEndsAt: Date | null },
  now = new Date(),
) {
  const { trialEndsAt } = subscription;
  const status = effectiveSubscriptionStatus(subscription, now);
  const onTrial = subscription.status === "TRIALING" && trialEndsAt !== null;
  return {
    status,
    trialExpired: onTrial && status === "PAUSED",
    trialDaysLeft: onTrial
      ? Math.max(
          0,
          Math.ceil((trialEndsAt.getTime() - now.getTime()) / 86_400_000),
        )
      : null,
  };
}

const HOUR = 60 * 60_000;

/**
 * When Stripe should start charging a clinic that subscribes during its free
 * trial, in Unix seconds. Stripe needs at least 48 hours, so the last two days
 * are rounded up in favor of the doctor, to a whole day so that retries match.
 */
export function firstChargeAt(
  subscription: { status: SubscriptionStatus; trialEndsAt: Date | null },
  now = new Date(),
): number | undefined {
  if (
    !subscription.trialEndsAt ||
    effectiveSubscriptionStatus(subscription, now) !== "TRIALING"
  )
    return undefined;
  const day = 24 * HOUR;
  const earliest = now.getTime() + 49 * HOUR;
  const end = subscription.trialEndsAt.getTime();
  return Math.floor(
    (end >= earliest ? end : Math.ceil(earliest / day) * day) / 1000,
  );
}

export function hasWorkspaceAccess(status: SubscriptionStatus): boolean {
  return status === "ACTIVE" || status === "TRIALING";
}

export function canAddDoctor(
  plan: SubscriptionPlanDefinition,
  currentDoctorCount: number,
): boolean {
  if (currentDoctorCount < 0) return false;
  return plan.maxDoctors === null || currentDoctorCount < plan.maxDoctors;
}

export function canAddLocation(
  plan: SubscriptionPlanDefinition,
  currentLocationCount: number,
): boolean {
  if (currentLocationCount < 0) return false;
  return plan.maxLocations === null || currentLocationCount < plan.maxLocations;
}

export function calculateMessagingOverageMxn(
  plan: SubscriptionPlanDefinition,
  usedMxn: number,
  nextChargeMxn: number,
): number | null {
  if (usedMxn < 0 || nextChargeMxn < 0) return null;
  if (plan.messagingBilling === "CONTRACTED") return null;

  const included = plan.includedMessagingMxn ?? 0;
  return Math.max(0, usedMxn + nextChargeMxn - included);
}
