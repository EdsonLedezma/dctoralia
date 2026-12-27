export const paymentMethods = [
  "EFECTIVO",
  "TARJETA",
  "TRANSFERENCIA",
  "OTRO",
] as const;
export type PaymentMethod = (typeof paymentMethods)[number];

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
  OTRO: "Otro",
};

export const paymentStatusLabels = {
  PAID: "Pagada",
  PARTIAL: "Parcial",
  PENDING: "Pendiente",
};

export const maxPaymentCents = 2_147_483_647;

export function paymentSummary(
  priceCents: number,
  payments: {
    amountCents: number;
    refundedCents?: number;
    voidedAt?: Date | null;
  }[],
) {
  const paidCents = payments.reduce(
    (total, payment) =>
      total +
      (payment.voidedAt
        ? 0
        : payment.amountCents - (payment.refundedCents ?? 0)),
    0,
  );
  const balanceCents = Math.max(0, priceCents - paidCents);
  const status =
    balanceCents === 0 ? "PAID" : paidCents > 0 ? "PARTIAL" : "PENDING";
  return { priceCents, paidCents, balanceCents, status } as const;
}

export function parsePaymentAmount(value: string): number | null {
  const match = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match?.[1]) return null;
  const amount =
    Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return amount > 0 && amount <= maxPaymentCents ? amount : null;
}

const mxn = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
});
export const formatMxn = (amountCents: number) => mxn.format(amountCents / 100);
