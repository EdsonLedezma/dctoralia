"use client";

import { useState } from "react";
import Link from "next/link";
import type { ArcoRight } from "@prisma/client";
import { ArcoFields } from "~/components/legal/arco-fields";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { MedicalProfileSharing } from "~/components/legal/medical-profile-sharing";
import { arcoRightLabels, arcoStatusLabels } from "~/lib/legal/arco";
import { clinicPrivacyHref } from "~/lib/legal/clinic-privacy";
import { api } from "~/trpc/react";

const due = (value: Date) =>
  value.toLocaleDateString("es-MX", { dateStyle: "long", timeZone: "UTC" });

export function PatientPrivacyView() {
  const portal = api.clinicLegal.portal.useQuery();
  const utils = api.useUtils();
  const [clinicSlug, setClinicSlug] = useState("");
  const [right, setRight] = useState<ArcoRight>("ACCESS");
  const [details, setDetails] = useState("");
  const submit = api.clinicLegal.submitPortalArco.useMutation({
    onSuccess: () => {
      setDetails("");
      void utils.clinicLegal.portal.invalidate();
    },
  });

  if (portal.isPending)
    return (
      <div
        role="status"
        className="mx-auto max-w-3xl space-y-5 px-4 pt-5 sm:px-8 sm:pt-8"
      >
        <span className="sr-only">Cargando…</span>
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-56 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    );
  if (portal.isError)
    return (
      <p role="alert" className="p-6 text-sm">
        {portal.error.message}
      </p>
    );
  const clinics = portal.data.clinics;
  const selected = clinicSlug || clinics[0]?.slug || "";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 pt-5 pb-8 sm:px-8 sm:pt-8">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-[-0.035em] sm:text-3xl">
          Privacidad
        </h1>
        <p className="text-muted-foreground text-sm">
          Cada consultorio es responsable de tus datos. Consulta su aviso y
          ejerce tus derechos ARCO.
        </p>
      </header>

      <MedicalProfileSharing />

      <Card>
        <CardHeader>
          <CardTitle>Avisos de privacidad</CardTitle>
        </CardHeader>
        <CardContent>
          {!clinics.length ? (
            <p className="text-muted-foreground text-sm">
              Aún no tienes consultorios vinculados a tu portal.
            </p>
          ) : (
            <ul className="divide-border divide-y text-sm">
              {clinics.map((clinic) => (
                <li
                  key={clinic.slug}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <span>{clinic.name}</span>
                  {clinic.published ? (
                    <Button asChild size="sm" variant="ghost">
                      <Link href={clinicPrivacyHref(clinic.slug)}>
                        Ver aviso
                      </Link>
                    </Button>
                  ) : (
                    <span className="text-muted-foreground text-xs">
                      Aviso pendiente de publicar
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {clinics.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Nueva solicitud ARCO</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                submit.mutate({ clinicSlug: selected, right, details });
              }}
            >
              {clinics.length > 1 && (
                <div className="space-y-2">
                  <Label htmlFor="portal-clinic">Consultorio</Label>
                  <Select value={selected} onValueChange={setClinicSlug}>
                    <SelectTrigger id="portal-clinic" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {clinics.map((clinic) => (
                        <SelectItem key={clinic.slug} value={clinic.slug}>
                          {clinic.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <ArcoFields
                id="arco-portal"
                right={right}
                details={details}
                onRight={setRight}
                onDetails={setDetails}
                disabled={submit.isPending}
              />
              {submit.error && (
                <p role="alert" className="text-sm">
                  {submit.error.message}
                </p>
              )}
              {submit.data && (
                <p role="status" className="text-sm">
                  Enviamos tu solicitud. El consultorio debe responder a más
                  tardar el {due(submit.data.responseDueAt)}.
                </p>
              )}
              <Button
                type="submit"
                disabled={submit.isPending || details.trim().length < 10}
              >
                {submit.isPending ? "Enviando…" : "Enviar solicitud"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Mis solicitudes</CardTitle>
        </CardHeader>
        <CardContent>
          {!portal.data.requests.length ? (
            <p className="text-muted-foreground text-sm">
              No has enviado solicitudes.
            </p>
          ) : (
            <ul className="divide-border divide-y">
              {portal.data.requests.map((request) => (
                <li key={request.id} className="space-y-2 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">
                      {arcoRightLabels[request.right]}
                    </span>
                    <Badge variant="secondary">
                      {arcoStatusLabels[request.status]}
                    </Badge>
                    <span className="text-muted-foreground">
                      {request.clinic.name}
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    {request.respondedAt
                      ? `Respondida el ${request.respondedAt.toLocaleDateString("es-MX", { dateStyle: "long" })}`
                      : `Respuesta a más tardar el ${due(request.responseDueAt)}`}
                  </p>
                  {request.response && (
                    <p className="bg-muted rounded-xl p-3 whitespace-pre-line">
                      {request.response}
                    </p>
                  )}
                  {request.hasExport && (
                    <Button asChild size="sm" variant="outline">
                      <a href={`/api/clinic-legal/arco/${request.id}/export`}>
                        Descargar mi expediente
                      </a>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
