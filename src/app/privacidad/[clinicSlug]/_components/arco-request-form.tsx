"use client";

import { useState } from "react";
import type { ArcoRight } from "@prisma/client";
import { ArcoFields } from "~/components/legal/arco-fields";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { api } from "~/trpc/react";

export function ArcoRequestForm({ clinicSlug }: { clinicSlug: string }) {
  const channels = api.clinicLegal.publicChannels.useQuery();
  const [medium, setMedium] = useState<"email" | "phone">("email");
  const [contact, setContact] = useState("");
  const [requester, setRequester] = useState("");
  const [right, setRight] = useState<ArcoRight>("ACCESS");
  const [details, setDetails] = useState("");
  const [code, setCode] = useState("");
  const send = api.clinicLegal.sendArcoCode.useMutation();
  const submit = api.clinicLegal.submitPublicArco.useMutation();

  if (channels.isPending) return <p role="status" className="mt-4 text-sm">Cargando…</p>;
  const available = channels.data ?? { email: false, phone: false };
  if (!available.email && !available.phone) {
    return (
      <p className="text-muted-foreground mt-4 text-sm leading-6">
        Envía tu solicitud al contacto de privacidad indicado en este aviso.
      </p>
    );
  }
  const activeMedium = available[medium] ? medium : available.email ? "email" : "phone";

  if (submit.data) {
    return (
      <p role="status" className="mt-4 text-sm leading-6">
        Recibimos tu solicitud. La clínica debe responderte a más tardar el{" "}
        {submit.data.responseDueAt.toLocaleDateString("es-MX", { dateStyle: "long", timeZone: "UTC" })} por el
        medio que verificaste.
      </p>
    );
  }

  const challengeId = send.data?.challengeId;
  return (
    <form
      className="mt-5 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!challengeId) {
          send.mutate({ clinicSlug, ...(activeMedium === "email" ? { email: contact } : { phone: contact }) });
          return;
        }
        submit.mutate({ clinicSlug, requester, right, details, challengeId, code });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="arco-requester">Nombre completo del titular</Label>
        <Input id="arco-requester" value={requester} onChange={(event) => setRequester(event.target.value)}
          minLength={2} maxLength={160} required autoComplete="name" />
      </div>
      <ArcoFields id="arco-public" right={right} details={details} onRight={setRight} onDetails={setDetails} />
      <fieldset className="space-y-2" disabled={Boolean(challengeId)}>
        <legend className="text-sm font-medium">Verifica tu identidad</legend>
        {available.email && available.phone && (
          <div className="flex gap-2">
            <Button type="button" size="sm" variant={activeMedium === "email" ? "secondary" : "ghost"}
              aria-pressed={activeMedium === "email"} onClick={() => setMedium("email")}>Correo</Button>
            <Button type="button" size="sm" variant={activeMedium === "phone" ? "secondary" : "ghost"}
              aria-pressed={activeMedium === "phone"} onClick={() => setMedium("phone")}>Teléfono</Button>
          </div>
        )}
        <Label htmlFor="arco-contact">{activeMedium === "email" ? "Correo electrónico" : "Teléfono celular"}</Label>
        <Input id="arco-contact" type={activeMedium === "email" ? "email" : "tel"} value={contact}
          onChange={(event) => setContact(event.target.value)} required
          autoComplete={activeMedium === "email" ? "email" : "tel"} />
      </fieldset>
      {challengeId && (
        <div className="space-y-2">
          <Label htmlFor="arco-code">Código de verificación</Label>
          <Input id="arco-code" inputMode="numeric" pattern="\d{6}" maxLength={6} value={code}
            onChange={(event) => setCode(event.target.value)} required autoComplete="one-time-code" />
          <p className="text-muted-foreground text-xs">Te enviamos un código de seis dígitos. Caduca en 10 minutos.</p>
        </div>
      )}
      {(send.error ?? submit.error) && (
        <p role="alert" className="text-sm">{(send.error ?? submit.error)?.message}</p>
      )}
      <Button type="submit" disabled={send.isPending || submit.isPending || details.trim().length < 10}>
        {challengeId
          ? submit.isPending ? "Enviando…" : "Enviar solicitud"
          : send.isPending ? "Enviando código…" : "Enviar código"}
      </Button>
    </form>
  );
}
