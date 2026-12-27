"use client";

import { useState } from "react";
import Link from "next/link";
import { OperationsShell } from "~/components/operations/operations-shell";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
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
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6 sm:px-8">
        <h1 className="text-3xl font-semibold tracking-tight">
          Lista de espera
        </h1>
        {list.isPending ? (
          <p role="status">Cargando solicitudes…</p>
        ) : list.isError || list.data?.error ? (
          <div role="alert" className="space-y-3">
            <p>No se pudo cargar la lista.</p>
            <Button variant="outline" onClick={() => void list.refetch()}>
              Reintentar
            </Button>
          </div>
        ) : !entries.length ? (
          <Card>
            <CardContent className="space-y-3">
              <p>Todavía no tienes solicitudes en la lista de espera.</p>
              <Button asChild variant="outline">
                <Link href="/patient/doctors">Buscar doctores</Link>
              </Button>
            </CardContent>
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
              <Card key={entry.id}>
                <CardContent className="space-y-2">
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
                </CardContent>
              </Card>
            );
          })
        )}
      </main>
    </OperationsShell>
  );
}
