"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { api } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";

const statusLabels = {
  ACTIVE: "Activa",
  TRIALING: "En prueba",
  PAUSED: "Sin activar",
  PAST_DUE: "Pago pendiente",
  CANCELED: "Cancelada",
};

export function BillingSettings() {
  const query = api.billing.summary.useQuery();
  const checkout = api.billing.checkout.useMutation();
  const portal = api.billing.portal.useMutation();
  const [plan, setPlan] = useState<"PRO" | "AGENTIC" | "ENTERPRISE" | "CUSTOM">(
    "PRO",
  );
  const [additionalDoctorSeats, setAdditionalDoctorSeats] = useState(0);
  const pending = checkout.isPending || portal.isPending;
  async function openBilling(kind: "checkout" | "portal") {
    try {
      const result = unwrapTrpcResult(
        kind === "checkout"
          ? await checkout.mutateAsync({ plan, additionalDoctorSeats })
          : await portal.mutateAsync(),
      );
      window.location.assign(result.url);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo abrir facturación",
      );
    }
  }
  if (query.isLoading) return <Skeleton className="h-24 w-full" />;
  const data = query.data?.result;
  if (!data)
    return (
      <div
        role="alert"
        className="text-muted-foreground flex flex-wrap items-center gap-3 border-b py-4 text-sm"
      >
        {query.data?.message ?? "No se pudo cargar facturación."}
        <Button variant="ghost" size="sm" onClick={() => void query.refetch()}>
          Reintentar
        </Button>
      </div>
    );
  const trialMessage = data.trialExpired
    ? "Tu prueba gratis terminó. Conservamos toda tu información. Elige un plan para volver a usar las funciones en pausa."
    : data.trialDaysLeft !== null
      ? `Prueba gratis: ${data.trialDaysLeft === 1 ? "queda 1 día" : `quedan ${data.trialDaysLeft} días`}`
      : null;
  const canCheckout = !data.hasSubscription || data.status === "CANCELED";
  return (
    <section
      aria-label="Suscripción y facturación"
      className="space-y-4 border-b py-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 text-sm">
          <p className="font-medium">
            {data.plan === "PRO"
              ? "Básico"
              : data.plan === "AGENTIC"
                ? "Agentic IA"
                : data.plan === "ENTERPRISE"
                  ? "Enterprise"
                  : "Custom"}
            <span className="text-muted-foreground ml-2 font-normal">
              {data.trialExpired
                ? "Prueba terminada"
                : statusLabels[data.status]}
            </span>
          </p>
          {trialMessage && (
            <p role="status" className="text-sm">
              {trialMessage}
              {!data.trialExpired && data.trialEndsAt && (
                <span className="text-muted-foreground">
                  {" "}
                  · Termina el{" "}
                  {new Date(data.trialEndsAt).toLocaleDateString("es-MX", {
                    day: "numeric",
                    month: "long",
                  })}
                </span>
              )}
            </p>
          )}
          <p className="text-muted-foreground text-xs">
            {data.monthlyPriceMxn !== null
              ? `$${data.monthlyPriceMxn.toLocaleString("es-MX")} MXN / mes`
              : "Precio según contrato"}{" "}
            ·{" "}
            {data.includedMessagingMxn !== null
              ? `Crédito previsto para mensajería: $${data.includedMessagingMxn} MXN`
              : "Mensajería según contrato"}
          </p>
          {data.includedMessagingMxn !== null && (
            <p className="text-muted-foreground text-xs">
              El cálculo y cobro del consumo real de mensajería aún no está
              activo.
            </p>
          )}
          {data.currentPeriodEnd && (
            <p className="text-muted-foreground text-xs">
              {data.cancelAtPeriodEnd
                ? "Finaliza"
                : data.status === "TRIALING"
                  ? "Prueba gratis · Primer cobro"
                  : "Próximo periodo"}
              : {new Date(data.currentPeriodEnd).toLocaleDateString("es-MX")}
            </p>
          )}
          {data.plan === "ENTERPRISE" && (
            <p className="text-muted-foreground text-xs">
              {data.doctorSeatCount} doctores incluidos en tu suscripción.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Actualizar estado
          </Button>
          {data.hasCustomer && (
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => void openBilling("portal")}
            >
              Administrar pagos
            </Button>
          )}
        </div>
      </div>
      {canCheckout && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select
            value={plan}
            onValueChange={(value) => {
              if (
                value === "PRO" ||
                value === "AGENTIC" ||
                value === "ENTERPRISE" ||
                value === "CUSTOM"
              )
                setPlan(value);
            }}
            disabled={pending}
          >
            <SelectTrigger
              aria-label="Plan de suscripción"
              className="w-full sm:w-72"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="PRO">Básico — $800 MXN/mes</SelectItem>
              <SelectItem value="AGENTIC">
                Agentic IA — $1,200 MXN/mes
              </SelectItem>
              <SelectItem value="ENTERPRISE">
                Enterprise — $2,500 MXN/mes, 3 doctores incluidos
              </SelectItem>
              <SelectItem value="CUSTOM">
                Custom · desarrollo y mensajería extendida
              </SelectItem>
            </SelectContent>
          </Select>
          <Button
            size="sm"
            disabled={pending}
            onClick={() => void openBilling("checkout")}
          >
            {checkout.isPending ? "Abriendo…" : "Continuar a Stripe"}
          </Button>
          <p className="text-muted-foreground text-xs">
            {data.trialDaysLeft !== null && !data.trialExpired
              ? "Conservas tus días de prueba. El primer cobro se hace cuando terminan."
              : "Se activa al confirmar el pago."}
          </p>
        </div>
      )}
      {canCheckout && plan === "ENTERPRISE" && (
        <label className="flex max-w-sm flex-col gap-1 text-sm">
          <span>Doctores adicionales ($400 MXN/mes cada uno)</span>
          <Input
            aria-label="Doctores adicionales"
            type="number"
            min={0}
            max={97}
            step={1}
            value={additionalDoctorSeats}
            onChange={(event) =>
              setAdditionalDoctorSeats(
                Math.max(
                  0,
                  Math.min(97, Number.parseInt(event.target.value, 10) || 0),
                ),
              )
            }
            disabled={pending}
          />
          <span className="text-muted-foreground text-xs">
            Total mensual: $
            {(2500 + additionalDoctorSeats * 400).toLocaleString("es-MX")} MXN
          </span>
        </label>
      )}
    </section>
  );
}
