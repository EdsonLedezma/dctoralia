"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { DepositRefund } from "~/components/appointments/deposit-refund";
import { AppointmentPaymentButton } from "~/components/appointments/appointment-payment";
import { OperationsShell } from "~/components/operations/operations-shell";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { DatePicker } from "~/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import {
  formatMxn,
  paymentMethodLabels,
  paymentMethods,
} from "~/server/domain/payments/payment-status";
import { cashCutCsv } from "~/server/domain/payments/csv-export";
import { api, type RouterOutputs } from "~/trpc/react";
import { toast } from "sonner";

type Cut = RouterOutputs["payments"]["cashCut"];

function exportCut(cut: Cut) {
  const localTime = new Intl.DateTimeFormat("es-MX", {
    timeZone: cut.timeZone,
    dateStyle: "short",
    timeStyle: "medium",
  });
  const month = cut.date.slice(0, 7);
  const rows: (string | number)[][] = [
    [
      "Tipo",
      "Fecha",
      "Paciente",
      "Método",
      "Monto en centavos",
      "Moneda",
      "Referencia",
      "Estado",
      "Motivo de anulación",
      "Cita",
      "Cobro",
    ],
    ...cut.payments.map((payment) => [
      "Cobro",
      localTime.format(payment.paidAt),
      payment.appointment.patient.user.name,
      payment.source === "ONLINE"
        ? "Tarjeta en línea"
        : paymentMethodLabels[payment.method],
      payment.amountCents - payment.refundedCents,
      payment.currency,
      payment.reference ?? "",
      payment.voidedAt ? "Anulado" : "Vigente",
      payment.voidReason ?? "",
      payment.appointment.id,
      payment.id,
    ]),
    ...cut.unpaid.map((appointment) => [
      "Cita con saldo pendiente",
      `${cut.date} ${appointment.time}`,
      appointment.patient.user.name,
      "",
      appointment.balanceCents,
      "MXN",
      "",
      "Pendiente",
      "",
      appointment.id,
      "",
    ]),
    ...paymentMethods.flatMap((method) => [
      [
        "Total del día",
        cut.date,
        "",
        paymentMethodLabels[method],
        cut.dayTotals.byMethod[method],
        "MXN",
      ],
      [
        "Total del mes",
        month,
        "",
        paymentMethodLabels[method],
        cut.monthTotals.byMethod[method],
        "MXN",
      ],
    ]),
    [
      "Total del día",
      cut.date,
      "",
      "Cobros manuales",
      cut.dayTotals.totalCents,
      "MXN",
    ],
    [
      "Total del mes",
      month,
      "",
      "Cobros manuales",
      cut.monthTotals.totalCents,
      "MXN",
    ],
    ["Total del día", cut.date, "", "En línea", cut.dayOnlineCents, "MXN"],
    ["Total del mes", month, "", "En línea", cut.monthOnlineCents, "MXN"],
  ];
  const url = URL.createObjectURL(
    new Blob(
      [
        cashCutCsv(
          rows.map((row) =>
            Array.from({ length: 11 }, (_, index) => row[index] ?? ""),
          ),
        ),
      ],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `corte-${cut.date}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function VoidPayment({ payment }: { payment: Cut["payments"][number] }) {
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const sending = useRef(false);
  const utils = api.useUtils();
  const voidPayment = api.payments.void.useMutation();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason.trim() || sending.current) return;
    sending.current = true;
    try {
      await voidPayment.mutateAsync({ paymentId: payment.id, reason });
      setOpen(false);
      toast.success("Cobro anulado");
      await Promise.all([
        utils.payments.cashCut.invalidate(),
        utils.payments.forDay.invalidate(),
      ]);
    } finally {
      sending.current = false;
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (sending.current) return;
        if (next) {
          setReason("");
          voidPayment.reset();
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" className="min-h-11">
          Anular
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Anular cobro</DialogTitle>
          <DialogDescription>
            {payment.appointment.patient.user.name} ·{" "}
            {formatMxn(payment.amountCents)} ·{" "}
            {paymentMethodLabels[payment.method]}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => void submit(event).catch(() => undefined)}
        >
          <div className="space-y-2">
            <Label htmlFor={fieldId}>Motivo de anulación</Label>
            <Textarea
              id={fieldId}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required
              maxLength={500}
              disabled={voidPayment.isPending}
            />
          </div>
          {voidPayment.error && (
            <p role="alert" className="text-sm">
              {voidPayment.error.message}
            </p>
          )}
          <DialogFooter>
            <Button
              type="submit"
              variant="destructive"
              disabled={voidPayment.isPending || !reason.trim()}
            >
              {voidPayment.isPending ? "Anulando…" : "Anular cobro"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CutTotals({
  title,
  totals,
}: {
  title: string;
  totals: Cut["dayTotals"];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <p className="text-2xl font-semibold tabular-nums">
          {formatMxn(totals.totalCents)}
        </p>
      </CardHeader>
      <CardContent>
        <dl className="space-y-2 text-sm">
          {paymentMethods.map((method) => (
            <div key={method} className="flex justify-between gap-2">
              <dt className="text-muted-foreground">
                {paymentMethodLabels[method]}
              </dt>
              <dd className="tabular-nums">
                {formatMxn(totals.byMethod[method])}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

export function CashCut() {
  const [selected, setSelected] = useState("");
  const cut = api.payments.cashCut.useQuery({ date: selected || undefined });
  const data = cut.data;
  const collectionTime =
    data &&
    new Intl.DateTimeFormat("es-MX", {
      timeZone: data.timeZone,
      timeStyle: "short",
    });
  const monthLabel =
    data &&
    new Intl.DateTimeFormat("es-MX", {
      timeZone: "UTC",
      month: "long",
      year: "numeric",
    }).format(new Date(`${data.date}T12:00:00Z`));

  return (
    <OperationsShell>
      <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-3xl font-semibold tracking-tight">Caja</h1>
          <Button
            disabled={!data || cut.isError || cut.isFetching}
            onClick={() => data && exportCut(data)}
          >
            Exportar CSV
          </Button>
        </header>
        <DatePicker
          label="Fecha del corte"
          value={selected || data?.date || ""}
          onValueChange={setSelected}
        />
        {cut.isPending && (
          <p role="status" className="text-muted-foreground text-sm">
            Cargando corte…
          </p>
        )}
        {cut.error && (
          <div role="alert" className="space-y-2">
            <p>{cut.error.message}</p>
            <Button variant="outline" onClick={() => void cut.refetch()}>
              Reintentar
            </Button>
          </div>
        )}
        {data && collectionTime && !cut.isError && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <CutTotals
                title="Cobros manuales del día"
                totals={data.dayTotals}
              />
              <CutTotals
                title={`Cobros manuales de ${monthLabel}`}
                totals={data.monthTotals}
              />
            </div>
            {(data.dayOnlineCents > 0 ||
              data.monthOnlineCents > 0 ||
              data.payments.some((payment) => payment.source === "ONLINE")) && (
              <Card>
                <CardHeader>
                  <CardTitle>Cobros en línea</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-6 text-sm">
                  <p>Del día · {formatMxn(data.dayOnlineCents)}</p>
                  <p>Del mes · {formatMxn(data.monthOnlineCents)}</p>
                </CardContent>
              </Card>
            )}
            <Card>
              <CardHeader>
                <CardTitle>Cobros del día</CardTitle>
              </CardHeader>
              <CardContent>
                {!data.payments.length && (
                  <p className="text-muted-foreground text-sm">
                    Sin cobros registrados.
                  </p>
                )}
                <ul className="divide-border divide-y">
                  {data.payments.map((payment) => (
                    <li
                      key={payment.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 break-words">
                        <p className="font-medium">
                          {payment.appointment.patient.user.name}
                        </p>
                        <p className="text-muted-foreground text-sm">
                          {collectionTime.format(payment.paidAt)} ·{" "}
                          {payment.source === "ONLINE"
                            ? "Tarjeta en línea"
                            : paymentMethodLabels[payment.method]}
                          {payment.reference && ` · ${payment.reference}`}
                        </p>
                        {payment.appointment.refundPending && (
                          <p className="text-sm">Reembolso en proceso</p>
                        )}
                        {payment.refundedCents > 0 && (
                          <p className="text-sm">
                            Reembolso · {formatMxn(payment.refundedCents)}
                          </p>
                        )}
                        {payment.voidedAt && (
                          <p className="text-sm">
                            Anulado · {payment.voidReason}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium tabular-nums">
                          {formatMxn(payment.amountCents)}
                        </span>
                        {!payment.voidedAt && payment.source === "MANUAL" && (
                          <VoidPayment payment={payment} />
                        )}
                        {!payment.voidedAt &&
                          payment.source === "ONLINE" &&
                          payment.appointment.status === "CANCELLED" &&
                          !payment.appointment.refundPending && (
                            <DepositRefund
                              appointmentId={payment.appointment.id}
                            />
                          )}
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Citas completadas con saldo pendiente</CardTitle>
              </CardHeader>
              <CardContent>
                {!data.unpaid.length && (
                  <p className="text-muted-foreground text-sm">
                    Sin citas completadas con cobro pendiente.
                  </p>
                )}
                <ul className="divide-border divide-y">
                  {data.unpaid.map(
                    ({ id, time, patient, service, balanceCents }) => (
                      <li
                        key={id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div>
                          <p className="font-medium">{patient.user.name}</p>
                          <p className="text-muted-foreground text-sm">
                            {time} · {service.name} · Saldo{" "}
                            {formatMxn(balanceCents)}
                          </p>
                        </div>
                        <AppointmentPaymentButton
                          appointmentId={id}
                          patientName={patient.user.name}
                          priceCents={service.priceCents}
                          balanceCents={balanceCents}
                        />
                      </li>
                    ),
                  )}
                </ul>
              </CardContent>
            </Card>
          </>
        )}
      </main>
    </OperationsShell>
  );
}
