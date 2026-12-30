"use client";

import Link from "next/link";
import { CheckCircle2, ChevronRight, Circle } from "lucide-react";
import { Card } from "~/components/ui/card";
import { api } from "~/trpc/react";

/** Setup progress for a doctor. Disappears once every step is done. */
export function FirstStepsCard({
  canManageLocations,
}: {
  canManageLocations: boolean;
}) {
  const locations = api.workspace.locations.list.useQuery();
  const services = api.services.getMyServices.useQuery();
  const schedules = api.schedule.getMine.useQuery();
  const patients = api.guestBooking.contacts.useQuery({});
  const queries = [locations, services, schedules, patients];
  // A failed query must not tell the doctor that something is missing.
  if (queries.some((query) => !query.data?.result)) return null;

  const steps = [
    {
      label: "Crea tu consultorio",
      done: true,
      href: "/dashboard/workspace",
    },
    ...(canManageLocations
      ? [
          {
            label: "Agrega la ubicación donde atiendes",
            done: !!locations.data?.result?.some((item) => item.isActive),
            href: "#ubicaciones",
          },
        ]
      : []),
    {
      label: "Agrega tus servicios",
      done: !!services.data?.result?.some((item) => item.isActive),
      href: "/dashboard/services",
    },
    {
      label: "Define tus horarios",
      done: !!schedules.data?.result?.some((item) => item.isActive),
      href: "/dashboard/schedule",
    },
    {
      label: "Registra o importa a tus pacientes",
      done: !!patients.data?.result?.length,
      href: "/dashboard/patients",
    },
  ];
  const done = steps.filter((step) => step.done).length;
  if (done === steps.length) return null;

  return (
    <Card className="border-border bg-card gap-0 overflow-hidden rounded-lg p-0 shadow-none">
      <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
        <h2 className="text-sm font-semibold">Primeros pasos</h2>
        <p className="text-muted-foreground text-xs tabular-nums">
          {done} de {steps.length} listos
        </p>
      </div>
      <ol className="divide-border divide-y">
        {steps.map((step) => {
          const Icon = step.done ? CheckCircle2 : Circle;
          return (
            <li key={step.label}>
              <Link
                href={step.href}
                className="hover:bg-accent/50 focus-visible:outline-ring flex min-h-11 items-center gap-3 px-5 py-3 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2"
              >
                <Icon
                  className="text-muted-foreground size-4 shrink-0"
                  aria-hidden="true"
                />
                <span
                  className={
                    step.done
                      ? "text-muted-foreground flex-1"
                      : "flex-1 font-medium"
                  }
                >
                  {step.label}
                </span>
                <span className="text-muted-foreground text-xs">
                  {step.done ? "Listo" : "Pendiente"}
                </span>
                <ChevronRight
                  className="text-muted-foreground size-4 shrink-0"
                  aria-hidden="true"
                />
              </Link>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
