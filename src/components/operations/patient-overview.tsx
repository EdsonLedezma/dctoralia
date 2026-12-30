"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ChevronRight, HeartPulse, Pill, Search } from "lucide-react";
import {
  byStart,
  isUpcoming,
} from "~/app/patient/_components/appointment-model";
import {
  AppointmentRow,
  UpcomingCard,
  UpcomingSkeleton,
} from "~/app/patient/_components/appointment-card";
import {
  AppointmentSheets,
  type AppointmentTask,
} from "~/app/patient/_components/appointment-sheets";
import {
  LoadProblem,
  PatientPage,
} from "~/app/patient/_components/patient-page";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { api } from "~/trpc/react";
import { MyDoctorsList } from "./my-doctors";
import { OperationsShell } from "./operations-shell";

const dateLabel = (value: Date | string) =>
  new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "long",
    timeZone: "America/Mexico_City",
  }).format(new Date(value));
const greeting = () => {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: "America/Mexico_City",
    }).format(new Date()),
  );
  return hour < 12
    ? "Buenos días"
    : hour < 19
      ? "Buenas tardes"
      : "Buenas noches";
};

export function PatientOverview() {
  const { data: session } = useSession();
  const [task, setTask] = useState<AppointmentTask>(null);
  const appointments = api.appointments.listMine.useQuery();
  const myDoctors = api.patientDoctors.list.useQuery();
  const profile = api.auth.getProfile.useQuery();
  const patientId = profile.data?.result?.patient?.id;
  const history = api.patients.getMedicalHistory.useQuery(
    { patientId: patientId ?? "" },
    { enabled: Boolean(patientId) },
  );
  const signedRecords = api.clinical.mySignedRecords.useQuery(undefined, {
    enabled: Boolean(patientId),
  });
  const upcoming = useMemo(() => {
    const now = new Date();
    return (appointments.data?.result ?? [])
      .filter((item) => isUpcoming(item, now))
      .sort(byStart);
  }, [appointments.data?.result]);
  const [next, ...later] = upcoming;
  const doctors = myDoctors.data?.result ?? [];
  const prescription = signedRecords.data?.result?.prescriptions.find(
    (item) => !item.voidedAt,
  );
  const encounters = signedRecords.data?.result?.encounters.slice(0, 2) ?? [];
  const medical = history.data?.result;
  // Only a loaded answer counts: a failed query is not an empty profile.
  const historyLoaded = history.data?.error === null;
  const profileIsEmpty =
    historyLoaded &&
    !medical?.bloodType &&
    ![
      medical?.allergies,
      medical?.medications,
      medical?.chronicDiseases,
      medical?.surgeries,
    ].some((items) => items?.length);

  const firstName = session?.user?.name?.split(" ")[0] ?? "";
  return (
    <OperationsShell role="PATIENT">
      <PatientPage
        wide
        title={
          <>
            {greeting()}
            {firstName ? `, ${firstName}` : ""}
          </>
        }
      >
        <div className="grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,1fr)] lg:items-start">
          <div className="min-w-0 space-y-7">
            <Section
              title="Tu próxima cita"
              link={
                upcoming.length > 0
                  ? { href: "/patient/appointments", label: "Ver todas" }
                  : undefined
              }
            >
              {appointments.isLoading ? (
                <UpcomingSkeleton />
              ) : appointments.isError || appointments.data?.error ? (
                <LoadProblem
                  action={
                    <Button
                      variant="outline"
                      onClick={() => void appointments.refetch()}
                    >
                      Reintentar
                    </Button>
                  }
                >
                  No pudimos cargar tus citas.
                </LoadProblem>
              ) : next ? (
                <div className="space-y-3">
                  <UpcomingCard appointment={next} onTask={setTask} primary />
                  {later.length > 0 && (
                    <Card className="divide-border gap-0 divide-y rounded-3xl p-0">
                      {later.slice(0, 2).map((item) => (
                        <AppointmentRow key={item.id} appointment={item} />
                      ))}
                    </Card>
                  )}
                </div>
              ) : (
                <Card className="gap-4 rounded-3xl p-5">
                  <p className="text-sm leading-6">
                    No tienes citas programadas.
                    <span className="text-muted-foreground block">
                      Elige un doctor, un horario y listo.
                    </span>
                  </p>
                  <Button asChild size="lg" className="w-full sm:w-fit">
                    <Link href="/patient/doctors">
                      <Search />
                      Agendar una consulta
                    </Link>
                  </Button>
                </Card>
              )}
            </Section>
          </div>

          <div className="min-w-0 space-y-7 lg:row-span-2">
            <Section
              title="Mis doctores"
              link={{ href: "/patient/doctors", label: "Buscar" }}
            >
              {myDoctors.isLoading ? (
                <Skeleton className="h-[4.75rem] rounded-3xl" />
              ) : myDoctors.isError || myDoctors.data?.error ? (
                <LoadProblem
                  action={
                    <Button
                      variant="outline"
                      onClick={() => void myDoctors.refetch()}
                    >
                      Reintentar
                    </Button>
                  }
                >
                  No pudimos cargar a tus doctores.
                </LoadProblem>
              ) : doctors.length ? (
                <Card className="gap-0 rounded-3xl p-0">
                  <MyDoctorsList doctors={doctors} />
                </Card>
              ) : (
                <p className="text-muted-foreground text-sm leading-6">
                  Aparecerán aquí cuando te agreguen o cuando agendes una cita.
                </p>
              )}
            </Section>

            <Section title="Tu perfil médico">
              {historyLoaded ? (
                <Card className="gap-0 rounded-3xl p-0">
                  <Link
                    href="/patient/medical-history"
                    className="active:bg-accent focus-visible:ring-ring flex min-h-[4.75rem] items-center gap-3 rounded-3xl p-4 transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                  >
                    <HeartPulse
                      className="text-muted-foreground size-5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm font-medium">
                        {profileIsEmpty
                          ? "Completa tu perfil médico"
                          : medical?.allergies.length
                            ? `Alergias: ${medical.allergies.join(", ")}`
                            : "Sin alergias registradas"}
                      </span>
                      <span className="text-muted-foreground mt-0.5 line-clamp-2 text-xs leading-5">
                        {profileIsEmpty
                          ? "Anota tus alergias y medicamentos. Todos tus doctores los verán."
                          : medical?.medications.length
                            ? medical.medications.join(" · ")
                            : "Sin medicamentos registrados"}
                      </span>
                    </span>
                    <ChevronRight
                      className="text-muted-foreground size-4 shrink-0"
                      aria-hidden="true"
                    />
                  </Link>
                </Card>
              ) : history.isError ||
                Boolean(history.data?.error) ||
                profile.isError ||
                Boolean(profile.data?.error) ? (
                <LoadProblem
                  action={
                    <Button
                      variant="outline"
                      onClick={() => {
                        void profile.refetch();
                        if (patientId) void history.refetch();
                      }}
                    >
                      Reintentar
                    </Button>
                  }
                >
                  No pudimos cargar tu perfil médico.
                </LoadProblem>
              ) : (
                <Skeleton className="h-[4.75rem] rounded-3xl" />
              )}
            </Section>
          </div>

          {/* Only what exists: no empty panels for records still to come. */}
          {(Boolean(prescription) || encounters.length > 0) && (
            <div className="min-w-0 space-y-7">
              {prescription && (
                <Section
                  title="Última receta"
                  link={{
                    href: "/patient/medical-history?vista=recetas",
                    label: "Ver recetas",
                  }}
                >
                  <Card className="gap-3 rounded-3xl p-5">
                    <p className="text-muted-foreground text-xs">
                      {prescription.doctor.user.name} ·{" "}
                      {dateLabel(prescription.issuedAt)}
                    </p>
                    <ul className="space-y-2.5">
                      {prescription.medications.map((medication) => (
                        <li
                          key={medication.id}
                          className="flex items-start gap-2.5 text-sm leading-5"
                        >
                          <Pill
                            className="text-muted-foreground mt-0.5 size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 break-words">
                            <strong className="font-medium">
                              {medication.name}
                            </strong>{" "}
                            · {medication.dose} · {medication.frequency}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                </Section>
              )}
              {encounters.length > 0 && (
                <Section
                  title="Consultas recientes"
                  link={{
                    href: "/patient/medical-history?vista=consultas",
                    label: "Ver todas",
                  }}
                >
                  <Card className="divide-border gap-0 divide-y rounded-3xl p-0">
                    {encounters.map((encounter) => (
                      <div key={encounter.id} className="px-5 py-4">
                        <p className="text-sm font-medium">
                          {encounter.doctor.user.name}
                        </p>
                        <p className="text-muted-foreground text-xs leading-5">
                          {dateLabel(encounter.encounterAt)}
                        </p>
                        {encounter.patientSummary && (
                          <p className="mt-1.5 line-clamp-3 text-sm leading-6">
                            {encounter.patientSummary}
                          </p>
                        )}
                      </div>
                    ))}
                  </Card>
                </Section>
              )}
            </div>
          )}
        </div>
      </PatientPage>
      <AppointmentSheets task={task} onClose={() => setTask(null)} />
    </OperationsShell>
  );
}

function Section({
  title,
  link,
  children,
}: {
  title: string;
  link?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-1.5 flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {link && (
          <Link
            href={link.href}
            className="text-muted-foreground hover:text-foreground focus-visible:outline-ring -mr-2 inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-sm font-medium focus-visible:outline-2"
          >
            {link.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
