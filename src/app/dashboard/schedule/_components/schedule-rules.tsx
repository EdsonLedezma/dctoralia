"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Skeleton } from "~/components/ui/skeleton";
import { api } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";

const reasons = {
  VACACIONES: "Vacaciones",
  CONGRESO: "Congreso",
  PERSONAL: "Personal",
  FESTIVO: "Festivo",
  OTRO: "Otro",
};
type Reason = keyof typeof reasons;

export function ScheduleRules() {
  const rulesQuery = api.schedule.getBookingRules.useQuery();
  const rules = rulesQuery.data?.result;
  if (rulesQuery.isPending) return <Skeleton className="mt-6 h-40" />;
  if (!rules)
    return (
      <p className="text-muted-foreground mt-6 text-sm" role="status">
        {rulesQuery.data?.message ??
          "No pudimos cargar los bloqueos y el tiempo entre citas."}
        <Button variant="ghost" onClick={() => void rulesQuery.refetch()}>
          Reintentar
        </Button>
      </p>
    );

  const dateTime = new Intl.DateTimeFormat("es-MX", {
    timeZone: rules.timezone,
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div className="mt-6 space-y-4">
      <Card>
        <CardContent>
          <BufferForm key={rules.bufferMinutes} minutes={rules.bufferMinutes} />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Bloqueos y vacaciones</h2>
              <p className="text-muted-foreground text-sm">
                Zona horaria del consultorio · {rules.timezone}
              </p>
            </div>
            <ExceptionForm today={rules.today} />
          </div>
          {rules.exceptions.length ? (
            <ul className="divide-border divide-y">
              {rules.exceptions.map((exception) => (
                <li
                  key={exception.id}
                  className="flex items-start justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-medium">{reasons[exception.reason]}</p>
                    <p className="text-muted-foreground text-sm tabular-nums">
                      {dateTime.formatRange(
                        exception.startsAt,
                        exception.endsAt,
                      )}
                    </p>
                    {exception.note && (
                      <p className="mt-1 text-sm break-words">
                        {exception.note}
                      </p>
                    )}
                  </div>
                  <RemoveException
                    id={exception.id}
                    label={reasons[exception.reason]}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              No tienes bloqueos vigentes ni próximos.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function BufferForm({ minutes }: { minutes: number }) {
  const [value, setValue] = useState(String(minutes));
  const [error, setError] = useState("");
  const utils = api.useUtils();
  const setBuffer = api.schedule.setBuffer.useMutation();

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      unwrapTrpcResult(
        await setBuffer.mutateAsync({ bufferMinutes: Number(value) }),
      );
      await utils.schedule.getBookingRules.invalidate();
      toast.success("Tiempo entre citas actualizado.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No pudimos guardar el cambio.",
      );
    }
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <h2 className="text-lg font-semibold">Tiempo entre citas</h2>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2">
          <Label htmlFor="schedule-buffer">Minutos de descanso</Label>
          <Input
            id="schedule-buffer"
            type="number"
            min={0}
            max={120}
            step={1}
            required
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="w-32"
          />
        </div>
        <Button
          disabled={setBuffer.isPending || value === String(minutes)}
          type="submit"
        >
          Guardar
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
    </form>
  );
}

function RemoveException({ id, label }: { id: string; label: string }) {
  const utils = api.useUtils();
  const remove = api.schedule.deleteException.useMutation();

  async function submit() {
    try {
      unwrapTrpcResult(await remove.mutateAsync({ id }));
      await utils.schedule.getBookingRules.invalidate();
      toast.success("Bloqueo eliminado.");
    } catch (cause) {
      toast.error(
        cause instanceof Error
          ? cause.message
          : "No pudimos eliminar el bloqueo.",
      );
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      disabled={remove.isPending}
      aria-label={`Eliminar bloqueo de ${label.toLowerCase()}`}
      onClick={() => void submit()}
    >
      Eliminar
    </Button>
  );
}

function ExceptionForm({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  const [allDay, setAllDay] = useState(true);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [reason, setReason] = useState<Reason>("VACACIONES");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [conflicts, setConflicts] = useState<
    Array<{
      id: string;
      date: string;
      time: string;
      patientName: string | null;
    }>
  >([]);
  const utils = api.useUtils();
  const create = api.schedule.createException.useMutation();

  function close() {
    setOpen(false);
    setConflicts([]);
    setError("");
    setNote("");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const result = unwrapTrpcResult(
        await create.mutateAsync({
          startDate,
          endDate,
          reason,
          note,
          ...(allDay
            ? ({ allDay: true } as const)
            : ({ allDay: false, startTime, endTime } as const)),
        }),
      );
      void utils.schedule.getBookingRules.invalidate();
      if (result.conflicts.length) setConflicts(result.conflicts);
      else {
        toast.success("Bloqueo guardado.");
        close();
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No pudimos guardar el bloqueo.",
      );
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (create.isPending) return;
        if (next) setOpen(true);
        else close();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">Nuevo bloqueo</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {conflicts.length
              ? "Bloqueo guardado con citas agendadas"
              : "Nuevo bloqueo"}
          </DialogTitle>
          <DialogDescription>
            {conflicts.length
              ? "Estas citas siguen agendadas. Puedes abrirlas para revisar si necesitan reprogramarse."
              : "Define el rango en la hora local del consultorio."}
          </DialogDescription>
        </DialogHeader>
        {conflicts.length ? (
          <>
            <ul
              className="divide-border max-h-64 divide-y overflow-y-auto"
              aria-label="Citas que coinciden con el bloqueo"
            >
              {conflicts.map((conflict) => (
                <li key={conflict.id} className="py-2 text-sm">
                  <Link
                    className="underline underline-offset-4"
                    href={`/dashboard/appointments?appointmentId=${encodeURIComponent(conflict.id)}`}
                  >
                    {conflict.patientName ?? "Paciente"} · {conflict.date} ·{" "}
                    {conflict.time}
                  </Link>
                </li>
              ))}
            </ul>
            <Button className="justify-self-end" onClick={close}>
              Cerrar
            </Button>
          </>
        ) : (
          <form className="space-y-4" onSubmit={save}>
            <div className="space-y-2">
              <Label htmlFor="exception-period">Duración del bloqueo</Label>
              <Select
                value={allDay ? "days" : "hours"}
                onValueChange={(value) => setAllDay(value === "days")}
              >
                <SelectTrigger id="exception-period" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="days">Día completo</SelectItem>
                  <SelectItem value="hours">Rango de horas</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-2">
                <Label htmlFor="exception-start-date">Fecha inicial</Label>
                <Input
                  type="date"
                  id="exception-start-date"
                  min={today}
                  required
                  value={startDate}
                  onChange={(event) => {
                    setStartDate(event.target.value);
                    if (endDate < event.target.value)
                      setEndDate(event.target.value);
                  }}
                />
              </div>
              <div className="min-w-0 space-y-2">
                <Label htmlFor="exception-end-date">
                  {allDay ? "Último día bloqueado" : "Fecha final"}
                </Label>
                <Input
                  type="date"
                  id="exception-end-date"
                  min={startDate}
                  required
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                />
              </div>
              {!allDay && (
                <>
                  <div className="min-w-0 space-y-2">
                    <Label htmlFor="exception-start-time">Hora de inicio</Label>
                    <Input
                      type="time"
                      id="exception-start-time"
                      required
                      value={startTime}
                      onChange={(event) => setStartTime(event.target.value)}
                    />
                  </div>
                  <div className="min-w-0 space-y-2">
                    <Label htmlFor="exception-end-time">Hora de término</Label>
                    <Input
                      type="time"
                      id="exception-end-time"
                      required
                      value={endTime}
                      onChange={(event) => setEndTime(event.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="exception-reason">Motivo</Label>
              <Select
                value={reason}
                onValueChange={(value: Reason) => setReason(value)}
              >
                <SelectTrigger id="exception-reason" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(reasons).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="exception-note">Nota (opcional)</Label>
              <Input
                id="exception-note"
                maxLength={500}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={close}
                disabled={create.isPending}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Guardando…" : "Guardar bloqueo"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
