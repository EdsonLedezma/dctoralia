"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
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
} from "~/server/domain/payments/payment-status";
import { api, type RouterOutputs } from "~/trpc/react";
import { toast } from "sonner";

type Service = NonNullable<
  RouterOutputs["stripeConnect"]["status"]
>["services"][number];

function ServiceDeposit({ service }: { service: Service }) {
  const field = useId();
  const [mode, setMode] = useState(service.depositMode);
  const [value, setValue] = useState(
    String(
      service.depositMode === "FIXED"
        ? service.depositValue / 100
        : service.depositValue || "",
    ),
  );
  const [required, setRequired] = useState(service.depositRequired);
  const [error, setError] = useState("");
  const utils = api.useUtils();
  const save = api.stripeConnect.saveDeposit.useMutation();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount =
      mode === "DISABLED"
        ? 0
        : mode === "FIXED"
          ? parsePaymentAmount(value)
          : Number(value);
    if (amount === null || !Number.isInteger(amount)) {
      setError("Escribe un monto o porcentaje válido.");
      return;
    }
    setError("");
    try {
      await save.mutateAsync({
        serviceId: service.id,
        mode,
        value: amount,
        required,
      });
      await utils.stripeConnect.status.invalidate();
      toast.success("Anticipo actualizado");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo guardar el anticipo.",
      );
    }
  }

  return (
    <form
      className="space-y-3 border-t py-4"
      onSubmit={(event) => void submit(event)}
    >
      <p className="font-medium">{service.name}</p>
      <p className="text-muted-foreground text-sm">
        {service.doctor.user.name} · {formatMxn(service.priceCents)}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${field}-mode`}>Tipo de anticipo</Label>
          <Select
            value={mode}
            onValueChange={(next: Service["depositMode"]) => {
              setMode(next);
              setValue("");
            }}
          >
            <SelectTrigger id={`${field}-mode`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="DISABLED">Desactivado</SelectItem>
              <SelectItem value="FIXED">Monto fijo</SelectItem>
              <SelectItem value="PERCENTAGE">
                Porcentaje del servicio
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        {mode !== "DISABLED" && (
          <div className="space-y-2">
            <Label htmlFor={`${field}-value`}>
              {mode === "FIXED" ? "Monto (MXN)" : "Porcentaje (%)"}
            </Label>
            <Input
              id={`${field}-value`}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              inputMode={mode === "FIXED" ? "decimal" : "numeric"}
              required
            />
          </div>
        )}
      </div>
      {mode !== "DISABLED" && (
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${field}-required`}
            checked={required}
            onCheckedChange={(checked) => setRequired(checked === true)}
          />
          <Label htmlFor={`${field}-required`}>
            Obligatorio para reservar en línea
          </Label>
        </div>
      )}
      {error && (
        <p className="text-sm" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="outline" disabled={save.isPending}>
        Guardar anticipo
      </Button>
    </form>
  );
}

export function StripeConnectSettings() {
  const search = useSearchParams();
  const status = api.stripeConnect.status.useQuery();
  const utils = api.useUtils();
  const onboard = api.stripeConnect.onboard.useMutation();
  const dashboard = api.stripeConnect.dashboard.useMutation();
  const refresh = api.stripeConnect.refresh.useMutation({
    onSuccess: () => utils.stripeConnect.status.invalidate(),
    onError: (error) => toast.error(error.message),
  });
  const refreshed = useRef(false);
  const current = status.data?.account;
  const { mutate: refreshAccount } = refresh;
  useEffect(() => {
    if (
      current &&
      search.get("stripeConnect") === "return" &&
      !refreshed.current
    ) {
      refreshed.current = true;
      refreshAccount();
    }
  }, [current, search, refreshAccount]);

  if (!status.data) return null;
  function openStripe(operation: () => Promise<{ url: string }>) {
    void operation()
      .then(({ url }) => window.location.assign(url))
      .catch((error: Error) => toast.error(error.message));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Anticipos en línea</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm" role="status">
          {!current
            ? "Conecta la cuenta de Stripe del consultorio para recibir anticipos."
            : current.chargesEnabled
              ? "Cobros habilitados"
              : current.detailsSubmitted
                ? "Stripe está revisando la cuenta"
                : "Registro en Stripe pendiente"}
          {current && (
            <span className="text-muted-foreground">
              {" "}
              ·{" "}
              {current.payoutsEnabled
                ? "Depósitos bancarios habilitados"
                : "Depósitos bancarios pendientes"}
            </span>
          )}
        </p>
        {search.get("stripeConnect") === "refresh" && (
          <p className="text-sm">
            El enlace venció. Continúa el registro para abrir uno nuevo.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {!current?.chargesEnabled && (
            <Button
              disabled={onboard.isPending}
              onClick={() => openStripe(() => onboard.mutateAsync())}
            >
              {current ? "Continuar en Stripe" : "Conectar con Stripe"}
            </Button>
          )}
          {current?.detailsSubmitted && (
            <Button
              variant="outline"
              disabled={dashboard.isPending}
              onClick={() => openStripe(() => dashboard.mutateAsync())}
            >
              Abrir panel de Stripe
            </Button>
          )}
          {current && (
            <Button
              variant="ghost"
              disabled={refresh.isPending}
              onClick={() => refresh.mutate()}
            >
              Actualizar estado
            </Button>
          )}
        </div>
        {current?.chargesEnabled &&
          status.data.services.map((service) => (
            <ServiceDeposit
              key={`${service.id}:${service.depositMode}:${service.depositValue}:${service.depositRequired}`}
              service={service}
            />
          ))}
      </CardContent>
    </Card>
  );
}
