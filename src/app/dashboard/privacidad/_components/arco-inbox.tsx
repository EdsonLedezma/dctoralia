"use client";

import { useState } from "react";
import type { ArcoStatus } from "@prisma/client";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { arcoRightLabels, arcoStatusLabels } from "~/lib/legal/arco";
import { api, type RouterOutputs } from "~/trpc/react";

type ArcoRequest = RouterOutputs["clinicLegal"]["inbox"]["requests"][number];
type NextStatus = Exclude<ArcoStatus, "RECEIVED">;

const due = (value: Date) => value.toLocaleDateString("es-MX", { dateStyle: "medium", timeZone: "UTC" });
const alertLabels = { OVERDUE: "Vencida", DUE_SOON: "Vence pronto" } as const;
const actions: Record<ArcoStatus, NextStatus[]> = {
  RECEIVED: ["IN_REVIEW", "APPROVED", "DENIED"],
  IN_REVIEW: ["APPROVED", "DENIED"],
  APPROVED: ["FULFILLED"],
  DENIED: [],
  FULFILLED: [],
};
const actionLabels: Record<NextStatus, string> = {
  IN_REVIEW: "Pasar a revisión",
  APPROVED: "Responder procedente",
  DENIED: "Responder no procedente",
  FULFILLED: "Marcar cumplida",
};

function TransitionDialog({ request, next, clinicId }: { request: ArcoRequest; next: NextStatus; clinicId: string }) {
  const [open, setOpen] = useState(false);
  const [response, setResponse] = useState("");
  const [communicated, setCommunicated] = useState(false);
  const [attachExport, setAttachExport] = useState(false);
  const [identityChecked, setIdentityChecked] = useState(false);
  const [publicPatientId, setPublicPatientId] = useState("");
  const utils = api.useUtils();
  const transition = api.clinicLegal.transitionArco.useMutation({
    onSuccess: () => {
      setOpen(false);
      void utils.clinicLegal.inbox.invalidate();
      void utils.clinicLegal.arcoAlerts.invalidate();
    },
  });
  const needsResponse = next === "APPROVED" || next === "DENIED";
  const isPublic = !request.requestedBy;
  const canAttach = request.right === "ACCESS" && next === "APPROVED";

  if (next === "IN_REVIEW") {
    return (
      <Button size="sm" variant="outline" disabled={transition.isPending}
        onClick={() => transition.mutate({ clinicId, id: request.id, status: next })}>
        {actionLabels[next]}
      </Button>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={next === "DENIED" ? "outline" : "default"}>{actionLabels[next]}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{actionLabels[next]}</DialogTitle>
          <DialogDescription>
            {arcoRightLabels[request.right]} · {request.requester}. La decisión queda registrada en la bitácora.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            transition.mutate({
              clinicId, id: request.id, status: next,
              ...(needsResponse && { response }),
              ...(isPublic && { communicated }),
              ...(attachExport && {
                attachExport, identityChecked,
                ...(!request.patientId && publicPatientId && { publicPatientId: publicPatientId.trim() }),
              }),
            });
          }}
        >
          {needsResponse && (
            <div className="space-y-2">
              <Label htmlFor={`response-${request.id}`}>Respuesta comunicada al titular</Label>
              <Textarea id={`response-${request.id}`} value={response} rows={5} maxLength={8000}
                onChange={(event) => setResponse(event.target.value)} required />
              {request.right === "CANCELLATION" && (
                <p className="text-muted-foreground text-xs leading-5">
                  Se agregará la explicación sobre la conservación del expediente clínico por cinco años
                  (NOM-004-SSA3-2012). Los datos del expediente no se borran.
                </p>
              )}
            </div>
          )}
          {canAttach && (
            <div className="space-y-3 rounded-xl border p-3">
              <div className="flex items-start gap-3">
                <Checkbox id={`attach-${request.id}`} checked={attachExport}
                  onCheckedChange={(value) => setAttachExport(value === true)} />
                <Label htmlFor={`attach-${request.id}`} className="leading-5 font-normal">
                  Adjuntar la exportación PDF del expediente
                </Label>
              </div>
              {attachExport && (
                <>
                  {!request.patientId && (
                    <div className="space-y-2">
                      <Label htmlFor={`patient-${request.id}`}>Identificador del expediente</Label>
                      <Input id={`patient-${request.id}`} value={publicPatientId} required
                        onChange={(event) => setPublicPatientId(event.target.value)} />
                      <p className="text-muted-foreground text-xs">Cópialo de la dirección del expediente del paciente.</p>
                    </div>
                  )}
                  <div className="flex items-start gap-3">
                    <Checkbox id={`identity-${request.id}`} checked={identityChecked}
                      onCheckedChange={(value) => setIdentityChecked(value === true)} />
                    <Label htmlFor={`identity-${request.id}`} className="leading-5 font-normal">
                      Verifiqué la identidad del titular o de su representante.
                    </Label>
                  </div>
                </>
              )}
            </div>
          )}
          {isPublic && (
            <div className="flex items-start gap-3">
              <Checkbox id={`communicated-${request.id}`} checked={communicated}
                onCheckedChange={(value) => setCommunicated(value === true)} />
              <Label htmlFor={`communicated-${request.id}`} className="leading-5 font-normal">
                Comuniqué la {next === "FULFILLED" ? "realización" : "respuesta"} a {request.contact}.
              </Label>
            </div>
          )}
          {transition.error && <p role="alert" className="text-sm">{transition.error.message}</p>}
          <DialogFooter>
            <Button type="submit" disabled={transition.isPending || (isPublic && !communicated) ||
              (attachExport && !identityChecked)}>
              {transition.isPending ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RequestItem({ request, clinicId }: { request: ArcoRequest; clinicId: string }) {
  return (
    <li className="space-y-3 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">{arcoRightLabels[request.right]}</h3>
        <Badge variant="secondary">{arcoStatusLabels[request.status]}</Badge>
        {request.alert && <Badge variant="outline">{alertLabels[request.alert]}</Badge>}
      </div>
      <p className="text-muted-foreground text-sm">
        {request.requester}
        {request.contact && ` · ${request.contact}`}
        {request.requestedBy ? " · Portal del paciente" : " · Formulario público"}
        {" · Recibida "}
        {request.receivedAt.toLocaleDateString("es-MX", { dateStyle: "medium" })}
      </p>
      <p className="text-sm whitespace-pre-line">{request.details}</p>
      <dl className="text-muted-foreground grid gap-1 text-sm sm:grid-cols-2">
        <div><dt className="inline">Responder a más tardar: </dt><dd className="inline tabular-nums">{due(request.responseDueAt)}</dd></div>
        {request.fulfillDueAt && (
          <div><dt className="inline">Hacer efectiva a más tardar: </dt><dd className="inline tabular-nums">{due(request.fulfillDueAt)}</dd></div>
        )}
      </dl>
      {request.response && (
        <p className="bg-muted rounded-xl p-3 text-sm whitespace-pre-line">{request.response}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {actions[request.status].map((next) => (
          <TransitionDialog key={next} request={request} next={next} clinicId={clinicId} />
        ))}
        {request.hasExport && (
          <Button asChild size="sm" variant="ghost">
            <a href={`/api/clinic-legal/arco/${request.id}/export`}>Descargar expediente adjunto</a>
          </Button>
        )}
      </div>
    </li>
  );
}

export function ArcoInbox({ clinicId }: { clinicId: string }) {
  const [page, setPage] = useState(1);
  const inbox = api.clinicLegal.inbox.useQuery({ page });
  const pages = Math.max(1, Math.ceil((inbox.data?.total ?? 0) / 25));

  return (
    <Card id="solicitudes-arco">
      <CardHeader>
        <CardTitle>Solicitudes ARCO</CardTitle>
        <p className="text-muted-foreground text-sm">
          Responde en 20 días hábiles y haz efectiva la respuesta procedente en 15 días hábiles.
        </p>
      </CardHeader>
      <CardContent>
        {inbox.isPending ? (
          <p role="status">Cargando solicitudes…</p>
        ) : inbox.isError ? (
          <p role="alert" className="text-sm">{inbox.error.message}</p>
        ) : !inbox.data.requests.length ? (
          <p className="text-muted-foreground text-sm">No hay solicitudes.</p>
        ) : (
          <>
            <ul className="divide-border divide-y">
              {inbox.data.requests.map((request) => (
                <RequestItem key={request.id} request={request} clinicId={clinicId} />
              ))}
            </ul>
            {pages > 1 && (
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
                <span className="text-muted-foreground text-sm tabular-nums">{page} / {pages}</span>
                <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
