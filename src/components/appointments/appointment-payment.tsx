"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  formatMxn,
  parsePaymentAmount,
  paymentMethodLabels,
  paymentMethods,
  type PaymentMethod,
} from "~/server/domain/payments/payment-status";
import { api } from "~/trpc/react";
import { toast } from "sonner";

export function AppointmentPaymentButton({
  appointmentId,
  patientName,
  priceCents,
  balanceCents,
}: {
  appointmentId: string;
  patientName: string;
  priceCents: number;
  balanceCents: number;
}) {
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("EFECTIVO");
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const request = useRef<{ key: string; id: string } | null>(null);
  const sending = useRef(false);
  const utils = api.useUtils();
  const record = api.payments.record.useMutation();

  function changeOpen(next: boolean) {
    if (sending.current) return;
    if (next && !request.current) {
      setAmount(balanceCents > 0 ? (balanceCents / 100).toFixed(2) : "");
      setMethod("EFECTIVO");
      setReference("");
      setError("");
    }
    setOpen(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const amountCents = parsePaymentAmount(amount);
    if (amountCents === null) {
      setError("Escribe un monto mayor a cero con hasta dos decimales.");
      return;
    }
    const data = { appointmentId, amountCents, method, reference };
    const key = JSON.stringify(data);
    if (request.current?.key !== key)
      request.current = { key, id: crypto.randomUUID() };

    sending.current = true;
    setError("");
    try {
      await record.mutateAsync({ ...data, paymentId: request.current.id });
      request.current = null;
      setOpen(false);
      toast.success("Cobro registrado");
      await Promise.all([
        utils.payments.forDay.invalidate(),
        utils.payments.cashCut.invalidate(),
      ]);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo registrar el cobro.",
      );
    } finally {
      sending.current = false;
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="min-h-11">
          Registrar cobro
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar cobro</DialogTitle>
          <DialogDescription>
            {patientName || "Paciente"} · Servicio {formatMxn(priceCents)} ·
            Saldo {formatMxn(balanceCents)}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          <div className="space-y-2">
            <Label htmlFor={`${fieldId}-amount`}>Monto (MXN)</Label>
            <Input
              id={`${fieldId}-amount`}
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
              disabled={record.isPending}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${fieldId}-method`}>Método de pago</Label>
            <Select
              value={method}
              onValueChange={(value: PaymentMethod) => setMethod(value)}
              disabled={record.isPending}
            >
              <SelectTrigger id={`${fieldId}-method`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {paymentMethods.map((value) => (
                  <SelectItem key={value} value={value}>
                    {paymentMethodLabels[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${fieldId}-reference`}>
              Referencia (opcional)
            </Label>
            <Input
              id={`${fieldId}-reference`}
              value={reference}
              maxLength={160}
              onChange={(event) => setReference(event.target.value)}
              disabled={record.isPending}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={record.isPending}>
              {record.isPending ? "Registrando…" : "Guardar cobro"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
