"use client";

import Link from "next/link";
import { ChevronRight, MapPin, Video } from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import {
  appointmentOptions,
  appointmentPlace,
  dayNumber,
  longDay,
  relativeDay,
  shortMonth,
  statusLabels,
  type PatientAppointment,
} from "./appointment-model";
import type { AppointmentTask } from "./appointment-sheets";

export function DateTile({ date }: { date: Date | string }) {
  return (
    <span
      aria-hidden="true"
      className="bg-muted flex size-12 shrink-0 flex-col items-center justify-center rounded-2xl"
    >
      <span className="text-lg leading-5 font-semibold tabular-nums">
        {dayNumber(date)}
      </span>
      <span className="text-muted-foreground text-xs leading-4">
        {shortMonth(date)}
      </span>
    </span>
  );
}

/** An upcoming visit with what the patient can do about it. */
export function UpcomingCard({
  appointment,
  onTask,
  primary = false,
}: {
  appointment: PatientAppointment;
  onTask: (task: AppointmentTask) => void;
  /** Only the next visit carries the main action of the screen. */
  primary?: boolean;
}) {
  const now = new Date();
  const place = appointmentPlace(appointment);
  const options = appointmentOptions(appointment, now);
  const soon = relativeDay(appointment.date, now, appointment.timezone);
  const PlaceIcon = appointment.modality === "VIDEO" ? Video : MapPin;
  return (
    <Card className="gap-0 rounded-3xl p-0">
      <Link
        href={`/patient/appointments/${appointment.id}`}
        className="active:bg-accent/50 focus-visible:ring-ring block space-y-3 rounded-t-3xl p-5 transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      >
        <span className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground text-sm">
            {soon ?? longDay(appointment.date, now)}
          </span>
          <Badge variant="outline">{statusLabels[appointment.status]}</Badge>
        </span>
        <span className="block">
          <span
            className={`block font-semibold tracking-tight ${primary ? "text-xl leading-7" : "text-base leading-6"}`}
          >
            {longDay(appointment.date, now)}, {appointment.time}
          </span>
          <span className="mt-1 block text-sm font-medium break-words">
            {appointment.doctor.user.name}
          </span>
          <span className="text-muted-foreground block text-sm break-words">
            {appointment.service?.name ?? "Consulta"}
          </span>
        </span>
        {place && (
          <span className="text-muted-foreground flex items-start gap-1.5 text-sm">
            <PlaceIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="line-clamp-2 min-w-0">{place.label}</span>
          </span>
        )}
      </Link>
      {options.mustCall && (
        <p className="text-muted-foreground px-5 pb-3 text-sm leading-6">
          Para {options.canCancel ? "reprogramar" : "cancelar o reprogramar"},
          llama al consultorio.
        </p>
      )}
      <div className="border-border flex flex-wrap gap-2 border-t p-3">
        {primary && place?.mapsUrl ? (
          <Button asChild className="flex-1">
            <a href={place.mapsUrl} target="_blank" rel="noopener noreferrer">
              <MapPin />
              Cómo llegar
            </a>
          </Button>
        ) : (
          (primary || !(options.canReschedule || options.canCancel)) && (
            <Button
              asChild
              variant={primary ? "default" : "outline"}
              className="flex-1"
            >
              <Link href={`/patient/appointments/${appointment.id}`}>
                Ver cita
              </Link>
            </Button>
          )
        )}
        {options.canReschedule && (
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => onTask({ kind: "reschedule", appointment })}
          >
            Reprogramar
          </Button>
        )}
        {!primary && options.canCancel && (
          <Button
            variant="ghost"
            className="flex-1"
            onClick={() => onTask({ kind: "cancel", appointment })}
          >
            Cancelar
          </Button>
        )}
      </div>
    </Card>
  );
}

export function UpcomingSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="border-border bg-card h-[17.5rem] animate-pulse rounded-3xl border motion-reduce:animate-none"
    />
  );
}

/** One line per visit, for history and for the visits after the next one. */
export function AppointmentRow({
  appointment,
}: {
  appointment: PatientAppointment;
}) {
  return (
    <Link
      href={`/patient/appointments/${appointment.id}`}
      aria-label={`${longDay(appointment.date)}, ${appointment.time}, ${appointment.doctor.user.name}, ${statusLabels[appointment.status]}`}
      className="hover:bg-accent/50 active:bg-accent focus-visible:ring-ring flex min-h-16 items-center gap-3 px-4 py-3 transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset sm:px-5"
    >
      <DateTile date={appointment.date} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">
          {appointment.doctor.user.name}
        </span>
        <span className="text-muted-foreground block truncate text-xs leading-5">
          {appointment.time} · {appointment.service?.name ?? "Consulta"}
        </span>
        <span className="text-muted-foreground block text-xs leading-5">
          {statusLabels[appointment.status]}
        </span>
      </span>
      <ChevronRight
        className="text-muted-foreground size-4 shrink-0"
        aria-hidden="true"
      />
    </Link>
  );
}
