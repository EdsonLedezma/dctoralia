import type { DepositMode } from "@prisma/client";

export const minimumDepositCents = 1_000;
// Stripe requires at least 30 minutes after session creation.
export const holdDurationMs = 31 * 60_000;

export function depositAmount(
  priceCents: number,
  mode: DepositMode,
  value: number,
) {
  if (priceCents <= 0 || value <= 0 || mode === "DISABLED") return 0;
  return Math.min(
    priceCents,
    mode === "FIXED" ? value : Math.round((priceCents * value) / 100),
  );
}

export function validDeposit(
  priceCents: number,
  mode: DepositMode,
  value: number,
) {
  if (mode === "DISABLED") return true;
  if (value < 1 || (mode === "PERCENTAGE" ? value > 100 : value > priceCents))
    return false;
  const amount = depositAmount(priceCents, mode, value);
  return amount >= minimumDepositCents && amount <= 99_999_999;
}

export function refundAllowed(
  start: Date,
  noticeHours: number,
  cancelledAt: Date,
) {
  return cancelledAt.getTime() <= start.getTime() - noticeHours * 3_600_000;
}
