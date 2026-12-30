"use client";

import { useState } from "react";
import { CalendarDays, CircleAlert } from "lucide-react";
import { toast } from "sonner";
import { DayRail, TimeGrid } from "~/components/appointments/day-time-picker";
import { Button } from "~/components/ui/button";
import { DatePicker } from "~/components/ui/date-picker";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "~/components/ui/sheet";
import { Skeleton } from "~/components/ui/skeleton";
import { useCompactOverlay } from "~/hooks/use-compact-overlay";
import { api } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";
import {
  appointmentDay,
  appointmentOptions,
  clinicDay,
  longDay,
  type PatientAppointment,
} from "./appointment-model";

export type AppointmentTask = {
  kind: "cancel" | "reschedule";
  appointment: PatientAppointment;
} | null;

/** Cancel and reschedule, the same way from every screen of the patient. */
export function AppointmentSheets({
  task,
  onClose,
}: {
  task: AppointmentTask;
  onClose: () => void;
}) {
  const compact = useCompactOverlay();
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open={Boolean(task)}
      onOpenChange={(open) => !open && !busy && onClose()}
    >
      <SheetContent
        side={compact ? "bottom" : "right"}
        className="gap-0 rounded-t-[28px] p-0 sm:rounded-none"
      >
        {task?.kind === "cancel" && (
          <CancelTask
            key={task.appointment.id}
            appointment={task.appointment}
            onClose={onClose}
            onBusy={setBusy}
          />
        )}
        {task?.kind === "reschedule" && (
          <RescheduleTask
            key={task.appointment.id}
            appointment={task.appointment}
            onClose={onClose}
            onBusy={setBusy}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

type TaskProps = {
  appointment: PatientAppointment;
  onClose: () => void;
  onBusy: (busy: boolean) => void;
};

function useRefreshAppointments() {
  const utils = api.useUtils();
  return () =>
    Promise.all([
      utils.appointments.listMine.invalidate(),
      utils.appointments.getById.invalidate(),
      utils.patientDoctors.list.invalidate(),
    ]);
}

const footer =
  "bg-popover/95 border-border sticky bottom-0 grid gap-2 border-t px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]";

function Problem({ children }: { children: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-sm font-medium">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

function CancelTask({ appointment, onClose, onBusy }: TaskProps) {
  const cancel = api.appointments.cancel.useMutation();
  const refresh = useRefreshAppointments();
  const [error, setError] = useState("");
  const { losesDeposit } = appointmentOptions(appointment, new Date());
  async function confirm() {
    setError("");
    onBusy(true);
    try {
      unwrapTrpcResult(
        await cancel.mutateAsync({
          id: appointment.id,
          reason: "Cancelada por el paciente",
        }),
      );
      toast.success("Cita cancelada");
      void refresh();
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No se pudo cancelar la cita.",
      );
    } finally {
      onBusy(false);
    }
  }
  return (
    <>
      <div className="space-y-4 px-5 pt-6 pb-5">
        <div className="space-y-1 pr-12">
          <SheetTitle className="text-lg">¿Cancelar tu cita?</SheetTitle>
          <SheetDescription className="leading-6">
            {longDay(appointment.date)} a las {appointment.time}, con{" "}
            {appointment.doctor.user.name}.
          </SheetDescription>
        </div>
        {losesDeposit && (
          <p className="bg-muted rounded-xl px-4 py-3 text-sm leading-6">
            Por la política del consultorio, el anticipo que pagaste no se
            devuelve automáticamente.
          </p>
        )}
        {error && <Problem>{error}</Problem>}
      </div>
      <div className={footer}>
        <Button
          variant="destructive"
          size="lg"
          className="h-12 text-base"
          disabled={cancel.isPending}
          onClick={() => void confirm()}
        >
          {cancel.isPending ? "Cancelando…" : "Sí, cancelar cita"}
        </Button>
        <Button
          variant="ghost"
          size="lg"
          disabled={cancel.isPending}
          onClick={onClose}
        >
          Conservar cita
        </Button>
      </div>
    </>
  );
}

function addDays(day: string, amount: number) {
  const date = new Date(`${day}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function RescheduleTask({ appointment, onClose, onBusy }: TaskProps) {
  const currentDay = appointmentDay(appointment);
  const today = clinicDay(new Date(), appointment.timezone);
  const [date, setDate] = useState(currentDay > today ? currentDay : today);
  const [time, setTime] = useState("");
  const [error, setError] = useState("");
  const move = api.appointments.reschedule.useMutation();
  const refresh = useRefreshAppointments();
  const slots = api.appointments.availableSlots.useQuery({
    appointmentId: appointment.id,
    date: new Date(`${date}T12:00:00.000Z`),
  });
  const month = Array.from({ length: 30 }, (_, index) => addDays(today, index));
  const days = month.includes(date) ? month : [...month, date].sort();
  const times = (slots.data?.result ?? []).filter(
    (slot) => date !== currentDay || slot !== appointment.time,
  );
  const ready = times.includes(time);

  async function confirm() {
    if (!ready) return;
    setError("");
    onBusy(true);
    try {
      unwrapTrpcResult(
        await move.mutateAsync({
          id: appointment.id,
          newDate: new Date(`${date}T12:00:00.000Z`),
          newTime: time,
        }),
      );
      toast.success("Cita reprogramada");
      void refresh();
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo reprogramar la cita.",
      );
      setTime("");
      void slots.refetch();
    } finally {
      onBusy(false);
    }
  }
  return (
    <>
      <div className="flex-1 space-y-5 px-5 pt-6 pb-5">
        <div className="space-y-1 pr-12">
          <SheetTitle className="text-lg">Reprogramar cita</SheetTitle>
          <SheetDescription className="leading-6">
            Ahora: {longDay(appointment.date)}, {appointment.time}.
          </SheetDescription>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">Día nuevo</h3>
            <DatePicker
              label="Fecha nueva"
              value={date}
              min={today}
              onValueChange={(value) => {
                setDate(value);
                setTime("");
              }}
            />
          </div>
          <DayRail
            className="-mx-5 px-5 sm:-mx-5 sm:px-5"
            dates={days}
            value={date}
            onChange={(value) => {
              setDate(value);
              setTime("");
            }}
          />
        </div>
        <div className="min-h-52">
          <h3 className="mb-3 text-sm font-semibold">{longDay(date)}</h3>
          {slots.isLoading ? (
            <div role="status" className="grid grid-cols-4 gap-2">
              <span className="sr-only">Consultando horarios…</span>
              {Array.from({ length: 12 }, (_, index) => (
                <Skeleton key={index} className="h-12 rounded-xl" />
              ))}
            </div>
          ) : slots.isError || slots.data?.error ? (
            <div role="alert" className="space-y-3 text-sm">
              <p>No pudimos consultar los horarios.</p>
              <Button variant="outline" onClick={() => void slots.refetch()}>
                Reintentar
              </Button>
            </div>
          ) : times.length === 0 ? (
            <p role="status" className="text-muted-foreground text-sm">
              No hay horarios libres este día. Prueba con otro.
            </p>
          ) : (
            <TimeGrid
              slots={times.map((slot) => ({ time: slot, available: true }))}
              value={time}
              onChange={setTime}
            />
          )}
        </div>
      </div>
      <div className={footer}>
        {error && <Problem>{error}</Problem>}
        <Button
          size="lg"
          className="h-12 text-base"
          disabled={!ready || move.isPending}
          onClick={() => void confirm()}
        >
          <CalendarDays />
          {move.isPending
            ? "Guardando…"
            : ready
              ? `Cambiar a las ${time}`
              : "Elige una hora"}
        </Button>
      </div>
    </>
  );
}
