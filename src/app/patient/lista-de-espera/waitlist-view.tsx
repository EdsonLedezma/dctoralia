"use client";

import { useState } from "react";
import Link from "next/link";
import {
  LoadProblem,
  PatientPage,
} from "~/app/patient/_components/patient-page";
import { OperationsShell } from "~/components/operations/operations-shell";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { api } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";

const statusLabel = {
  ACTIVE: "En espera",
  OFFERED: "Oferta disponible",
  BOOKED: "Cita solicitada",
  EXPIRED: "El periodo terminó",
  CANCELLED: "Solicitud cancelada",
};

function dateLabel(day: Date) {
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(day);
}

export function WaitlistView() {
  const list = api.waitlist.mine.useQuery(undefined, {
    refetchInterval: 60_000,
  });
  const accept = api.waitlist.accept.useMutation();
  const leave = api.waitlist.leave.useMutation();
  const [feedback, setFeedback] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const utils = api.useUtils();
  const entries = list.data?.result ?? [];

  async function respond(id: string, offerId?: string) {
    setFeedback(null);
    try {
      if (offerId) {
        unwrapTrpcResult(await accept.mutateAsync({ id: offerId }));
        await utils.appointments.listMine.invalidate();
      } else {
        unwrapTrpcResult(await leave.mutateAsync({ id }));
      }
    } catch (error) {
      setFeedback({
        id,
        message:
          error instanceof Error
            ? error.message
            : "No se pudo actualizar la solicitud.",
      });
    } finally {
      await list.refetch();
    }
  }

  return (
    <OperationsShell role="PATIENT">
      <PatientPage title="Lista de espera">
        {list.isPending ? (
          <div role="status">
            <span className="sr-only">Cargando solicitudes…</span>
            <Skeleton className="h-40 rounded-3xl" />
          </div>
        ) : list.isError || list.data?.error ? (
          <LoadProblem
            action={
              <Button variant="outline" onClick={() => void list.refetch()}>
                Reintentar
              </Button>
            }
          >
            No pudimos cargar tu lista.
          </LoadProblem>
        ) : !entries.length ? (
          <Card className="gap-4 rounded-3xl p-5">
            <p className="text-sm leading-6">
              No estás en ninguna lista.
              <span className="text-muted-foreground block">
                Cuando un doctor no tenga horarios, anótate y te avisamos si se
                libera uno.
              </span>
            </p>
            <Button asChild variant="outline" className="w-fit">
              <Link href="/patient/doctors">Buscar doctores</Link>
            </Button>
          </Card>
        ) : (
          entries.map((entry) => {
            const offer = entry.offers[0];
            const active = entry.validUntil.getTime() > list.dataUpdatedAt;
            const offered =
              entry.status === "OFFERED" &&
              offer?.status === "PENDING" &&
              offer.expiresAt.getTime() > list.dataUpdatedAt;
            const status =
              entry.status === "OFFERED" && !offered && active
                ? "ACTIVE"
                : !active &&
                    (entry.status === "ACTIVE" || entry.status === "OFFERED")
                  ? "EXPIRED"
                  : entry.status;
            return (
              <Card key={entry.id} className="rounded-3xl p-5">
                <div className="space-y-2">
                  <h2 className="font-semibold">{entry.doctor.user.name}</h2>
                  <p className="text-muted-foreground text-sm">
                    {entry.clinic.name} ·{" "}
                    {entry.service?.name ?? "Cualquier servicio activo"}
                  </p>
                  <p className="text-sm">
                    {dateLabel(entry.startDate)} al {dateLabel(entry.endDate)} ·{" "}
                    {statusLabel[status]}
                  </p>
                  {offered && (
                    <>
                      <p className="text-sm">
                        {dateLabel(offer.date)} a las {offer.time}. Vence a las{" "}
                        {offer.expiresAt.toLocaleTimeString("es-MX", {
                          timeZone: entry.clinic.timezone,
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        .
                      </p>
                      <Button
                        type="button"
                        disabled={accept.isPending || leave.isPending}
                        onClick={() => void respond(entry.id, offer.id)}
                      >
                        Solicitar cita
                      </Button>
                    </>
                  )}
                  {offer?.appointmentId && (
                    <Button asChild variant="outline">
                      <Link
                        href={`/patient/appointments/${offer.appointmentId}`}
                      >
                        Ver cita
                      </Link>
                    </Button>
                  )}
                  {active &&
                    (entry.status === "ACTIVE" ||
                      entry.status === "OFFERED") && (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={accept.isPending || leave.isPending}
                        onClick={() => void respond(entry.id)}
                      >
                        Salir de la lista
                      </Button>
                    )}
                  {feedback?.id === entry.id && (
                    <p role="alert" className="text-sm">
                      {feedback.message}
                    </p>
                  )}
                </div>
              </Card>
            );
          })
        )}
      </PatientPage>
    </OperationsShell>
  );
}
