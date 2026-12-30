"use client";

import { useEffect, useRef } from "react";
import { RadioGroup } from "radix-ui";
import { DatePicker } from "~/components/ui/date-picker";
import { cn } from "~/lib/utils";
import { Skeleton } from "~/components/ui/skeleton";
import { dateLabel, dayParts } from "./day-format";

export type BookingSlot = { time: string; available: boolean };

const parts = [
  { title: "Mañana", from: 0, to: 12 },
  { title: "Tarde", from: 12, to: 18 },
  { title: "Noche", from: 18, to: 24 },
] as const;
const choice =
  "border-border bg-card text-foreground hover:border-foreground/30 focus-visible:ring-ring data-[state=checked]:border-foreground data-[state=checked]:bg-accent data-[state=checked]:ring-foreground cursor-pointer border transition-[background-color,border-color,transform] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.97] data-[state=checked]:font-semibold data-[state=checked]:ring-1";

export function DayRail({
  dates,
  value,
  onChange,
  className,
}: {
  className?: string;
  dates: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const settled = useRef(false);
  useEffect(() => {
    const track = rail.current;
    const day = track?.querySelector<HTMLElement>(`[data-day="${value}"]`);
    if (!track || !day) return;
    const smooth =
      settled.current &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    settled.current = true;
    track.scrollTo({
      left: day.offsetLeft - (track.clientWidth - day.offsetWidth) / 2,
      behavior: smooth ? "smooth" : "auto",
    });
  }, [value]);
  return (
    <RadioGroup.Root
      ref={rail}
      aria-label="Día de la consulta"
      orientation="horizontal"
      value={value}
      onValueChange={onChange}
      className={cn(
        "scroll-rail relative -mx-4 flex gap-2 px-4 py-1 sm:-mx-8 sm:px-8",
        className,
      )}
    >
      {dates.map((date) => {
        const day = dayParts(date);
        return (
          <RadioGroup.Item
            key={date}
            value={date}
            data-day={date}
            aria-label={dateLabel(date)}
            className={`${choice} flex h-[4.75rem] w-14 shrink-0 snap-center flex-col items-center justify-center rounded-2xl`}
          >
            <span className="text-muted-foreground text-xs">{day.weekday}</span>
            <span className="text-xl leading-7 font-semibold tabular-nums">
              {day.day}
            </span>
            <span className="text-muted-foreground text-xs">{day.month}</span>
          </RadioGroup.Item>
        );
      })}
    </RadioGroup.Root>
  );
}

export function TimeGrid({
  slots,
  value,
  onChange,
}: {
  slots: BookingSlot[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <RadioGroup.Root
      aria-label="Hora de la consulta"
      value={value}
      onValueChange={onChange}
      className="space-y-4"
    >
      {parts.map(({ title, from, to }) => {
        const group = slots.filter((slot) => {
          const hour = Number(slot.time.slice(0, 2));
          return hour >= from && hour < to;
        });
        if (group.length === 0) return null;
        return (
          <div key={title}>
            <p className="text-muted-foreground mb-2 text-xs font-medium">
              {title}
            </p>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {group.map((slot) => (
                <RadioGroup.Item
                  key={slot.time}
                  value={slot.time}
                  disabled={!slot.available}
                  aria-label={`${slot.time}, ${slot.available ? "disponible" : "ocupado"}`}
                  className={`${choice} disabled:bg-muted disabled:text-muted-foreground h-12 rounded-xl text-base tabular-nums disabled:cursor-not-allowed disabled:line-through disabled:opacity-55`}
                >
                  {slot.time}
                </RadioGroup.Item>
              ))}
            </div>
          </div>
        );
      })}
    </RadioGroup.Root>
  );
}

export function DateTimeStep({
  dates,
  date,
  time,
  slots,
  min,
  max,
  onDateChange,
  onTimeChange,
}: {
  dates: string[];
  date: string;
  time: string;
  slots: BookingSlot[];
  min: string;
  max: string;
  onDateChange: (value: string) => void;
  onTimeChange: (value: string) => void;
}) {
  const free = slots.filter((slot) => slot.available).length;
  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">Día</h3>
          <DatePicker
            label="Fecha de la reserva"
            value={date}
            min={min}
            max={max}
            availableDates={dates}
            onValueChange={onDateChange}
          />
        </div>
        <DayRail dates={dates} value={date} onChange={onDateChange} />
      </div>
      <div>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-semibold">{dateLabel(date)}</h3>
          <p
            aria-live="polite"
            className="text-muted-foreground shrink-0 text-xs"
          >
            {free} {free === 1 ? "horario libre" : "horarios libres"}
          </p>
        </div>
        <TimeGrid slots={slots} value={time} onChange={onTimeChange} />
      </div>
    </div>
  );
}

export function DateTimeSkeleton() {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Consultando disponibilidad…</span>
      <div>
        <Skeleton className="mb-3 h-10 w-full rounded-full" />
        <div className="flex gap-2 overflow-hidden py-1">
          {Array.from({ length: 7 }, (_, index) => (
            <Skeleton
              key={index}
              className="h-[4.75rem] w-14 shrink-0 rounded-2xl"
            />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
        {Array.from({ length: 16 }, (_, index) => (
          <Skeleton key={index} className="h-12 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
