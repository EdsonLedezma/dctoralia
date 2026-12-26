"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parse,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { es } from "date-fns/locale";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "~/components/ui/button";
import { SegmentedControl } from "~/components/ui/segmented-control";
import { cn } from "~/lib/utils";
import { BeamOverlay } from "~/components/liquid-metal/beam-border";

export type CalendarTone = "confirmed" | "pending" | "done" | "cancelled";

export type CalendarAppointment = {
  id: string;
  /** Date key in `yyyy-MM-dd`. */
  date: string;
  /** Time in `HH:mm`. */
  time: string;
  duration?: number;
  title: string;
  subtitle?: string;
  statusLabel: string;
  tone: CalendarTone;
};

type CalendarView = "month" | "week" | "agenda";

const VIEW_OPTIONS = [
  { value: "month", label: "Mes" },
  { value: "week", label: "Semana" },
  { value: "agenda", label: "Lista" },
] as const;

const WEEK_OPTIONS = { locale: es, weekStartsOn: 1 } as const;
const HOUR_HEIGHT = 56;

export function todayKey(now = new Date()) {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

function keyToDate(key: string) {
  return parse(key, "yyyy-MM-dd", new Date());
}

function dateToKey(date: Date) {
  return format(date, "yyyy-MM-dd");
}

function minutesOf(time: string) {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

const toneClass: Record<CalendarTone, string> = {
  confirmed: "border-foreground/25 bg-accent text-foreground",
  pending: "border-dashed border-foreground/40 bg-card text-foreground",
  done: "border-border bg-muted text-muted-foreground",
  cancelled: "border-border bg-muted/60 text-muted-foreground line-through",
};

function AppointmentChip({
  appointment,
  onSelect,
  className,
}: {
  appointment: CalendarAppointment;
  onSelect: (appointment: CalendarAppointment) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onSelect(appointment);
      }}
      title={`${appointment.time} · ${appointment.title} · ${appointment.statusLabel}`}
      aria-label={`${appointment.time}, ${appointment.title}, ${appointment.statusLabel}`}
      className={cn(
        "focus-visible:ring-ring flex w-full min-w-0 items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-left text-[12px] leading-5 outline-none focus-visible:ring-2",
        toneClass[appointment.tone],
        className,
      )}
    >
      <span className="shrink-0 font-medium tabular-nums">
        {appointment.time}
      </span>
      <span className="truncate">{appointment.title}</span>
    </button>
  );
}

function MonthGrid({
  cursor,
  byDate,
  selectedDate,
  today,
  onSelectDate,
  onSelectAppointment,
}: {
  cursor: Date;
  byDate: Map<string, CalendarAppointment[]>;
  selectedDate: string;
  today: string;
  onSelectDate: (key: string) => void;
  onSelectAppointment: (appointment: CalendarAppointment) => void;
}) {
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(cursor), WEEK_OPTIONS),
    end: endOfWeek(endOfMonth(cursor), WEEK_OPTIONS),
  });

  return (
    <div role="grid" aria-label={format(cursor, "MMMM yyyy", { locale: es })}>
      <div role="row" className="grid grid-cols-7 pb-2">
        {days.slice(0, 7).map((day) => (
          <div
            key={day.toISOString()}
            role="columnheader"
            className="text-muted-foreground text-center text-xs font-medium capitalize"
          >
            {format(day, "EEE", { locale: es })}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {days.map((day) => {
          const key = dateToKey(day);
          const items = byDate.get(key) ?? [];
          const inMonth = isSameMonth(day, cursor);
          const isToday = key === today;
          const isSelected = key === selectedDate;
          return (
            <div
              key={key}
              role="gridcell"
              aria-selected={isSelected}
              onClick={() => onSelectDate(key)}
              className={cn(
                "flex min-h-16 cursor-pointer flex-col gap-1 rounded-xl border p-1 transition-colors sm:min-h-28 sm:p-1.5",
                inMonth
                  ? "border-border bg-card hover:bg-muted/50"
                  : "bg-muted/40 text-muted-foreground border-transparent",
                isSelected && "ring-foreground/70 ring-2 ring-offset-0",
              )}
            >
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onSelectDate(key);
                }}
                aria-label={`${format(day, "EEEE d 'de' MMMM", { locale: es })}${items.length ? `, ${items.length} citas` : ""}`}
                className={cn(
                  "focus-visible:ring-ring flex size-7 items-center justify-center self-start rounded-full text-xs font-medium tabular-nums outline-none focus-visible:ring-2",
                  isToday && "bg-foreground text-background",
                )}
              >
                {format(day, "d")}
              </button>
              {/* Mobile: dots. Desktop: chips. */}
              {items.length > 0 && (
                <div className="flex flex-wrap gap-0.5 px-1 sm:hidden">
                  {items.slice(0, 3).map((item) => (
                    <span
                      key={item.id}
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        item.tone === "cancelled" || item.tone === "done"
                          ? "bg-muted-foreground/50"
                          : "bg-foreground",
                      )}
                    />
                  ))}
                </div>
              )}
              <div className="hidden min-w-0 flex-col gap-1 sm:flex">
                {items.slice(0, 3).map((item) => (
                  <AppointmentChip
                    key={item.id}
                    appointment={item}
                    onSelect={onSelectAppointment}
                  />
                ))}
                {items.length > 3 && (
                  <span className="text-muted-foreground px-1.5 text-[12px]">
                    +{items.length - 3} más
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WeekGrid({
  cursor,
  byDate,
  selectedDate,
  today,
  onSelectDate,
  onSelectAppointment,
}: {
  cursor: Date;
  byDate: Map<string, CalendarAppointment[]>;
  selectedDate: string;
  today: string;
  onSelectDate: (key: string) => void;
  onSelectAppointment: (appointment: CalendarAppointment) => void;
}) {
  const days = eachDayOfInterval({
    start: startOfWeek(cursor, WEEK_OPTIONS),
    end: endOfWeek(cursor, WEEK_OPTIONS),
  });
  const weekItems = days.flatMap((day) => byDate.get(dateToKey(day)) ?? []);
  const firstHour = Math.min(
    8,
    ...weekItems.map((item) => Math.floor(minutesOf(item.time) / 60)),
  );
  const lastHour = Math.max(
    19,
    ...weekItems.map((item) =>
      Math.ceil((minutesOf(item.time) + (item.duration ?? 30)) / 60),
    ),
  );
  const hours = Array.from(
    { length: lastHour - firstHour },
    (_, index) => firstHour + index,
  );

  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[640px] grid-cols-[48px_repeat(7,minmax(0,1fr))]">
        <div />
        {days.map((day) => {
          const key = dateToKey(day);
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectDate(key)}
              className={cn(
                "focus-visible:ring-ring flex flex-col items-center gap-0.5 rounded-xl py-1.5 outline-none focus-visible:ring-2",
                key === selectedDate && "bg-accent",
              )}
            >
              <span className="text-muted-foreground text-xs capitalize">
                {format(day, "EEE", { locale: es })}
              </span>
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-full text-sm font-medium tabular-nums",
                  key === today && "bg-foreground text-background",
                )}
              >
                {format(day, "d")}
              </span>
            </button>
          );
        })}

        <div className="relative">
          {hours.map((hour) => (
            <div
              key={hour}
              style={{ height: HOUR_HEIGHT }}
              className="text-muted-foreground -translate-y-2 pr-2 text-right text-[11px] tabular-nums"
            >
              {String(hour).padStart(2, "0")}:00
            </div>
          ))}
        </div>
        {days.map((day) => {
          const key = dateToKey(day);
          return (
            <div
              key={key}
              onClick={() => onSelectDate(key)}
              className={cn(
                "border-border relative border-l",
                key === selectedDate && "bg-muted/40",
              )}
              style={{ height: hours.length * HOUR_HEIGHT }}
            >
              {hours.map((hour) => (
                <div
                  key={hour}
                  className="border-border/70 border-t"
                  style={{ height: HOUR_HEIGHT }}
                />
              ))}
              {(byDate.get(key) ?? []).map((item) => {
                const top =
                  ((minutesOf(item.time) - firstHour * 60) / 60) * HOUR_HEIGHT;
                const height = Math.max(
                  24,
                  ((item.duration ?? 30) / 60) * HOUR_HEIGHT - 2,
                );
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelectAppointment(item);
                    }}
                    aria-label={`${item.time}, ${item.title}, ${item.statusLabel}`}
                    style={{ top, height }}
                    className={cn(
                      "focus-visible:ring-ring absolute inset-x-1 overflow-hidden rounded-lg border px-1.5 py-1 text-left text-[12px] leading-4 outline-none focus-visible:ring-2",
                      toneClass[item.tone],
                    )}
                  >
                    <span className="block font-medium tabular-nums">
                      {item.time}
                    </span>
                    <span className="block truncate">{item.title}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AgendaList({
  cursor,
  byDate,
  today,
  onSelectAppointment,
}: {
  cursor: Date;
  byDate: Map<string, CalendarAppointment[]>;
  today: string;
  onSelectAppointment: (appointment: CalendarAppointment) => void;
}) {
  const days = eachDayOfInterval({
    start: startOfMonth(cursor),
    end: endOfMonth(cursor),
  }).filter((day) => byDate.has(dateToKey(day)));

  if (!days.length)
    return (
      <p className="text-muted-foreground py-12 text-center text-sm">
        No hay citas en {format(cursor, "MMMM", { locale: es })}.
      </p>
    );

  return (
    <ol className="divide-border divide-y">
      {days.map((day) => {
        const key = dateToKey(day);
        return (
          <li key={key} className="grid gap-3 py-4 sm:grid-cols-[140px_1fr]">
            <div className="flex items-baseline gap-2 sm:flex-col sm:gap-0">
              <span
                className={cn(
                  "text-2xl font-semibold tabular-nums",
                  key === today && "underline underline-offset-4",
                )}
              >
                {format(day, "d")}
              </span>
              <span className="text-muted-foreground text-xs capitalize">
                {format(day, "EEEE", { locale: es })}
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              {(byDate.get(key) ?? []).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectAppointment(item)}
                  className={cn(
                    "focus-visible:ring-ring flex items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm outline-none focus-visible:ring-2",
                    toneClass[item.tone],
                  )}
                >
                  <span className="w-12 shrink-0 font-medium tabular-nums">
                    {item.time}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {item.title}
                    </span>
                    {item.subtitle && (
                      <span className="text-muted-foreground block truncate text-xs no-underline">
                        {item.subtitle}
                      </span>
                    )}
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {item.statusLabel}
                  </span>
                </button>
              ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Month/week/list calendar for appointments. The selected day's
 * appointments are rendered by `renderDay` in a side panel, so each
 * role keeps its own actions.
 */
export function AppointmentCalendar({
  appointments,
  selectedDate,
  onSelectDate,
  renderDay,
  toolbarEnd,
}: {
  appointments: CalendarAppointment[];
  selectedDate: string;
  onSelectDate: (key: string) => void;
  renderDay: (date: string, appointments: CalendarAppointment[]) => ReactNode;
  toolbarEnd?: ReactNode;
}) {
  const today = todayKey();
  const [view, setView] = useState<CalendarView>("month");
  const [cursor, setCursor] = useState(() => keyToDate(selectedDate || today));

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarAppointment[]>();
    for (const appointment of [...appointments].sort((a, b) =>
      a.time.localeCompare(b.time),
    )) {
      const list = map.get(appointment.date) ?? [];
      list.push(appointment);
      map.set(appointment.date, list);
    }
    return map;
  }, [appointments]);

  const selectDate = (key: string) => {
    onSelectDate(key);
    const date = keyToDate(key);
    if (view !== "week" && !isSameMonth(date, cursor)) setCursor(date);
    if (view === "week") setCursor(date);
  };

  const step = (direction: 1 | -1) =>
    setCursor((current) =>
      view === "week"
        ? addWeeks(current, direction)
        : addMonths(startOfMonth(current), direction),
    );

  const goToday = () => {
    setCursor(keyToDate(today));
    onSelectDate(today);
  };

  const title =
    view === "week"
      ? `${format(startOfWeek(cursor, WEEK_OPTIONS), "d MMM", { locale: es })} – ${format(addDays(startOfWeek(cursor, WEEK_OPTIONS), 6), "d MMM yyyy", { locale: es })}`
      : format(cursor, "MMMM yyyy", { locale: es });

  const dayItems = byDate.get(selectedDate) ?? [];

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section
        aria-label="Calendario de citas"
        className="material-card border-border bg-card relative min-w-0 rounded-2xl border p-3 sm:p-4"
      >
        <BeamOverlay radius={16} />
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Anterior"
              onClick={() => step(-1)}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button type="button" variant="outline" onClick={goToday}>
              Hoy
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Siguiente"
              onClick={() => step(1)}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
          <h2
            aria-live="polite"
            className="ml-1 text-lg font-semibold tracking-tight capitalize"
          >
            {title}
          </h2>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {toolbarEnd}
            <SegmentedControl
              label="Vista del calendario"
              value={view}
              onValueChange={setView}
              options={VIEW_OPTIONS}
            />
          </div>
        </div>

        {view === "month" && (
          <MonthGrid
            cursor={cursor}
            byDate={byDate}
            selectedDate={selectedDate}
            today={today}
            onSelectDate={selectDate}
            onSelectAppointment={(item) => selectDate(item.date)}
          />
        )}
        {view === "week" && (
          <WeekGrid
            cursor={cursor}
            byDate={byDate}
            selectedDate={selectedDate}
            today={today}
            onSelectDate={selectDate}
            onSelectAppointment={(item) => selectDate(item.date)}
          />
        )}
        {view === "agenda" && (
          <AgendaList
            cursor={cursor}
            byDate={byDate}
            today={today}
            onSelectAppointment={(item) => selectDate(item.date)}
          />
        )}
      </section>

      <aside
        aria-label="Citas del día seleccionado"
        className="material-card border-border bg-card relative h-fit rounded-2xl border p-4 lg:sticky lg:top-6"
      >
        <BeamOverlay radius={16} />
        <div className="mb-3 flex items-center gap-2">
          <CalendarDays className="text-muted-foreground size-4" />
          <h2 className="text-sm font-semibold capitalize">
            {format(keyToDate(selectedDate || today), "EEEE d 'de' MMMM", {
              locale: es,
            })}
          </h2>
          <span className="text-muted-foreground ml-auto text-xs">
            {dayItems.length} {dayItems.length === 1 ? "cita" : "citas"}
          </span>
        </div>
        {renderDay(selectedDate || today, dayItems)}
      </aside>
    </div>
  );
}
