"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import DashboardWrapper from "~/components/auth/DashboardWrapper";
import {
  AppointmentCalendar,
  todayKey,
  type CalendarAppointment,
  type CalendarTone,
} from "~/components/appointments/appointment-calendar";
import { normalizeDirectoryText } from "~/components/doctors/directory-model";
import { ProductShell } from "~/components/shell/product-shell";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { api } from "~/trpc/react";
import {
  AppointmentRow,
  UpcomingCard,
  UpcomingSkeleton,
} from "../_components/appointment-card";
import {
  appointmentDay,
  byStart,
  isUpcoming,
  statusLabels,
} from "../_components/appointment-model";
import {
  AppointmentSheets,
  type AppointmentTask,
} from "../_components/appointment-sheets";
import { LoadProblem, PatientPage } from "../_components/patient-page";

const SEARCH_FROM = 6;
const tones: Record<string, CalendarTone> = {
  CONFIRMED: "confirmed",
  PENDING: "pending",
  CANCELLED: "cancelled",
};

export default function PatientAppointmentsPage() {
  const [task, setTask] = useState<AppointmentTask>(null);
  const [search, setSearch] = useState("");
  const [selectedDate, setSelectedDate] = useState(() => todayKey());
  const query = api.appointments.listMine.useQuery();
  const all = useMemo(() => query.data?.result ?? [], [query.data?.result]);
  const { upcoming, past } = useMemo(() => {
    const now = new Date();
    const ahead = new Set(all.filter((item) => isUpcoming(item, now)));
    return {
      upcoming: [...ahead].sort(byStart),
      past: all
        .filter((item) => !ahead.has(item))
        .sort((a, b) => byStart(b, a)),
    };
  }, [all]);
  const term = normalizeDirectoryText(search);
  const visiblePast = term
    ? past.filter((item) =>
        [item.doctor.user.name, item.service?.name ?? "", item.reason ?? ""]
          .map(normalizeDirectoryText)
          .some((value) => value.includes(term)),
      )
    : past;
  const calendar: CalendarAppointment[] = all.map((item) => ({
    id: item.id,
    date: appointmentDay(item),
    time: item.time,
    title: item.doctor.user.name,
    subtitle: item.service?.name ?? "Consulta",
    statusLabel: statusLabels[item.status] ?? item.status,
    tone: tones[item.status] ?? "done",
  }));

  return (
    <DashboardWrapper allowedRoles={["PATIENT"]}>
      <ProductShell role="PATIENT">
        <PatientPage
          title="Mis citas"
          action={
            <Button asChild>
              <Link href="/patient/doctors">
                <Plus />
                Nueva cita
              </Link>
            </Button>
          }
        >
          <Tabs defaultValue="upcoming" className="gap-4">
            <TabsList className="w-full">
              <TabsTrigger value="upcoming" className="px-2">
                Próximas
              </TabsTrigger>
              <TabsTrigger value="past" className="px-2">
                Pasadas
              </TabsTrigger>
              <TabsTrigger value="calendar" className="px-2">
                Calendario
              </TabsTrigger>
            </TabsList>
            {query.isLoading ? (
              <div role="status" className="space-y-3">
                <span className="sr-only">Cargando tus citas…</span>
                <UpcomingSkeleton />
                <UpcomingSkeleton />
              </div>
            ) : query.isError || query.data?.error ? (
              <LoadProblem
                action={
                  <Button
                    variant="outline"
                    onClick={() => void query.refetch()}
                  >
                    Reintentar
                  </Button>
                }
              >
                No pudimos cargar tus citas.
              </LoadProblem>
            ) : (
              <>
                <TabsContent value="upcoming" className="space-y-3">
                  {upcoming.length ? (
                    upcoming.map((item) => (
                      <UpcomingCard
                        key={item.id}
                        appointment={item}
                        onTask={setTask}
                      />
                    ))
                  ) : (
                    <Card className="gap-1 rounded-3xl p-5 text-sm leading-6">
                      <p className="font-medium">
                        No tienes citas programadas.
                      </p>
                      <p className="text-muted-foreground">
                        Toca “Nueva cita” para elegir doctor y horario.
                      </p>
                    </Card>
                  )}
                </TabsContent>
                <TabsContent value="past" className="space-y-3">
                  {past.length >= SEARCH_FROM && (
                    <div className="relative">
                      <Search
                        aria-hidden="true"
                        className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                      />
                      <Input
                        aria-label="Buscar en citas pasadas"
                        placeholder="Doctor o servicio"
                        inputMode="search"
                        enterKeyHint="search"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        className="pl-10"
                      />
                    </div>
                  )}
                  {visiblePast.length ? (
                    <Card className="divide-border gap-0 divide-y rounded-3xl p-0">
                      {visiblePast.map((item) => (
                        <AppointmentRow key={item.id} appointment={item} />
                      ))}
                    </Card>
                  ) : (
                    <p className="text-muted-foreground py-4 text-sm">
                      {past.length
                        ? "Ninguna cita coincide con tu búsqueda."
                        : "Aquí verás tus consultas anteriores."}
                    </p>
                  )}
                </TabsContent>
                <TabsContent value="calendar">
                  <AppointmentCalendar
                    appointments={calendar}
                    selectedDate={selectedDate}
                    onSelectDate={setSelectedDate}
                    renderDay={(date) => {
                      const items = all
                        .filter((item) => appointmentDay(item) === date)
                        .sort(byStart);
                      return items.length ? (
                        <div className="divide-border -mx-4 divide-y">
                          {items.map((item) => (
                            <AppointmentRow key={item.id} appointment={item} />
                          ))}
                        </div>
                      ) : (
                        <p className="text-muted-foreground py-4 text-sm">
                          Sin citas este día.
                        </p>
                      );
                    }}
                  />
                </TabsContent>
              </>
            )}
          </Tabs>
        </PatientPage>
        <AppointmentSheets task={task} onClose={() => setTask(null)} />
      </ProductShell>
    </DashboardWrapper>
  );
}
