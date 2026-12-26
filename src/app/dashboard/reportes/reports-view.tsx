"use client";

import { useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import { OperationsShell } from "~/components/operations/operations-shell";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { cashCutCsv } from "~/server/domain/payments/csv-export";
import {
  formatMxn,
  paymentMethodLabels,
  paymentMethods,
} from "~/server/domain/payments/payment-status";
import type { ClinicReport } from "~/server/domain/reports/reports";
import { api, type RouterOutputs } from "~/trpc/react";

const appointmentLabels = {
  PENDING: "Pendientes",
  CONFIRMED: "Confirmadas",
  COMPLETED: "Completadas",
  CANCELLED: "Canceladas",
  NO_SHOW: "Faltas",
} satisfies Record<keyof ClinicReport["statuses"], string>;
const statuses = Object.keys(appointmentLabels) as Array<
  keyof typeof appointmentLabels
>;
const percent = new Intl.NumberFormat("es-MX", {
  style: "percent",
  maximumFractionDigits: 1,
});
const decimal = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 });
const formatRate = (rate: number | null) =>
  rate === null ? "Sin datos" : percent.format(rate);
type Context = NonNullable<RouterOutputs["reports"]["context"]["result"]>;

function download(
  data: ClinicReport,
  filters: { startDate: string; endDate: string; locationId: string },
  doctor: string,
  location: string,
  timezone: string,
) {
  const rows: Array<Array<string | number>> = [
    ["Desde", filters.startDate],
    ["Hasta", filters.endDate],
    ["Zona horaria", timezone],
    ["Médico", doctor],
    ["Consultorio", location],
    [],
    ["Métrica", "Valor", "Unidad"],
    ...statuses.map((status) => [
      appointmentLabels[status],
      data.statuses[status],
      "citas",
    ]),
    ["Citas que debieron ocurrir", data.due, "citas"],
    ["Faltas entre citas que debieron ocurrir", data.noShows, "citas"],
    [
      "Tasa de faltas",
      data.noShowRate === null ? "" : data.noShowRate * 100,
      "%",
    ],
    ["Cancelaciones tardías", data.lateCancellations, "citas"],
    ["Pacientes nuevos", data.newPatients, "pacientes"],
    ["Pacientes recurrentes", data.returningPatients, "pacientes"],
    ...paymentMethods.map((method) => [
      paymentMethodLabels[method],
      data.payments[method] / 100,
      "MXN",
    ]),
    [
      "Total cobrado",
      paymentMethods.reduce(
        (total, method) => total + data.payments[method],
        0,
      ) / 100,
      "MXN",
    ],
    ["Tiempo reservado", data.reservedMinutes, "minutos"],
    ["Tiempo disponible", data.availableMinutes, "minutos"],
    [
      "Ocupación",
      data.occupancyRate === null ? "" : data.occupancyRate * 100,
      "%",
    ],
    ["Espera promedio para cita", data.averageWaitMinutes ?? "", "minutos"],
    ["Ofertas enviadas", data.offers, "ofertas"],
    ["Ofertas reservadas", data.offersBooked, "ofertas"],
    [
      "Conversión de ofertas",
      data.offerConversion === null ? "" : data.offerConversion * 100,
      "%",
    ],
  ];
  if (filters.locationId === "all") {
    rows.push(
      ["Altas en lista de espera", data.joined, "solicitudes"],
      ["Altas convertidas en cita", data.entriesBooked, "solicitudes"],
      [
        "Conversión de altas",
        data.registrationConversion === null
          ? ""
          : data.registrationConversion * 100,
        "%",
      ],
    );
  }
  const url = URL.createObjectURL(
    new Blob([cashCutCsv(rows)], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `reporte-${filters.startDate}-${filters.endDate}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function Bars({
  items,
  format,
}: {
  items: Array<{ label: string; value: number }>;
  format: (value: number) => string;
}) {
  const max = Math.max(1, ...items.map(({ value }) => value));
  return (
    <ul className="space-y-3">
      {items.map(({ label, value }) => (
        <li key={label} className="space-y-1">
          <div className="flex justify-between gap-4 text-sm">
            <span>{label}</span>
            <span className="tabular-nums">{format(value)}</span>
          </div>
          <div className="bg-muted h-2 rounded-full" aria-hidden="true">
            <div
              className="bg-foreground h-2 rounded-full"
              style={{ width: `${(100 * value) / max}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Report({ context }: { context: Context }) {
  const defaultFilters = {
    startDate: context.today.slice(0, 8) + "01",
    endDate: context.today,
    doctorId: "all",
    locationId: "all",
  };
  const [draft, setDraft] = useState(defaultFilters);
  const [applied, setApplied] = useState(defaultFilters);
  const summary = api.reports.summary.useQuery(
    {
      clinicId: context.clinicId,
      startDate: applied.startDate,
      endDate: applied.endDate,
      doctorId: applied.doctorId === "all" ? undefined : applied.doctorId,
      locationId: applied.locationId === "all" ? undefined : applied.locationId,
    },
    { retry: false },
  );
  const data = summary.data?.result;
  const error = summary.data?.error
    ? summary.data.message
    : summary.isError
      ? "No se pudo cargar el reporte."
      : null;
  const location =
    context.locations.find((item) => item.id === applied.locationId)?.name ??
    "Todos los consultorios";
  const doctor =
    context.doctors.find((item) => item.id === applied.doctorId)?.user.name ??
    "Todos los médicos disponibles";

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApplied(draft);
  }

  return (
    <>
      <form
        onSubmit={filter}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] lg:items-end"
      >
        <Label className="grid gap-2">
          Desde
          <Input
            required
            type="date"
            value={draft.startDate}
            onChange={(event) =>
              setDraft({ ...draft, startDate: event.target.value })
            }
          />
        </Label>
        <Label className="grid gap-2">
          Hasta
          <Input
            required
            type="date"
            min={draft.startDate}
            value={draft.endDate}
            onChange={(event) =>
              setDraft({ ...draft, endDate: event.target.value })
            }
          />
        </Label>
        <Label className="grid gap-2">
          Médico
          <Select
            value={draft.doctorId}
            onValueChange={(doctorId) => setDraft({ ...draft, doctorId })}
          >
            <SelectTrigger aria-label="Médico">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los disponibles</SelectItem>
              {context.doctors.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.user.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Label>
        <Label className="grid gap-2">
          Consultorio
          <Select
            value={draft.locationId}
            onValueChange={(locationId) => setDraft({ ...draft, locationId })}
          >
            <SelectTrigger aria-label="Consultorio">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {context.locations.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                  {!item.isActive && " (inactivo)"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Label>
        <Button type="submit">Aplicar filtros</Button>
      </form>
      <p className="text-muted-foreground text-sm">
        Zona horaria de la clínica · {context.timezone}
      </p>
      {summary.isPending ? (
        <p role="status">Calculando reporte…</p>
      ) : error ? (
        <div className="space-y-3" role="alert">
          <p>{error}</p>
          <Button variant="outline" onClick={() => void summary.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : (
        data && (
          <>
            <div className="flex justify-end">
              <Button
                variant="outline"
                onClick={() =>
                  download(data, applied, doctor, location, context.timezone)
                }
              >
                <Download aria-hidden="true" /> Exportar CSV
              </Button>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Citas por estado</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Bars
                    items={statuses.map((status) => ({
                      label: appointmentLabels[status],
                      value: data.statuses[status],
                    }))}
                    format={(value) => decimal.format(value)}
                  />
                  <p className="text-sm">
                    Tasa de faltas · {formatRate(data.noShowRate)} (
                    {data.noShows} de {data.due} citas que debieron ocurrir)
                  </p>
                  <p className="text-sm">
                    Cancelaciones tardías · {data.lateCancellations}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Ingresos cobrados</CardTitle>
                  <CardDescription>
                    {formatMxn(
                      paymentMethods.reduce(
                        (total, method) => total + data.payments[method],
                        0,
                      ),
                    )}{" "}
                    registrados durante el periodo
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Bars
                    items={paymentMethods.map((method) => ({
                      label: paymentMethodLabels[method],
                      value: data.payments[method],
                    }))}
                    format={formatMxn}
                  />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Pacientes atendidos</CardTitle>
                </CardHeader>
                <CardContent>
                  <Bars
                    items={[
                      { label: "Nuevos", value: data.newPatients },
                      { label: "Recurrentes", value: data.returningPatients },
                    ]}
                    format={(value) => decimal.format(value)}
                  />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Uso de agenda</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <p>
                    Ocupación · {formatRate(data.occupancyRate)} (
                    {decimal.format(data.reservedMinutes)} min reservados de{" "}
                    {decimal.format(data.availableMinutes)} min disponibles)
                  </p>
                  <p>
                    Espera promedio para cita ·{" "}
                    {data.averageWaitMinutes === null
                      ? "Sin datos"
                      : `${decimal.format(data.averageWaitMinutes / 1440)} días`}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Conversión de lista de espera</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <p>
                    Ofertas reservadas · {formatRate(data.offerConversion)} (
                    {data.offersBooked} de {data.offers} ofertas)
                  </p>
                  {applied.locationId === "all" && (
                    <p>
                      Solicitudes convertidas en cita ·{" "}
                      {formatRate(data.registrationConversion)} (
                      {data.entriesBooked} de {data.joined} solicitudes)
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )
      )}
    </>
  );
}

export function ReportsView() {
  const context = api.reports.context.useQuery(undefined, { retry: false });
  return (
    <OperationsShell>
      <main className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-8">
        <h1 className="text-3xl font-semibold tracking-tight">Reportes</h1>
        {context.isPending ? (
          <p role="status">Cargando filtros…</p>
        ) : context.data?.result ? (
          <Report
            key={context.data.result.clinicId}
            context={context.data.result}
          />
        ) : (
          <p role="alert">
            {context.data?.message ?? "No se pudieron cargar los filtros."}
          </p>
        )}
      </main>
    </OperationsShell>
  );
}
