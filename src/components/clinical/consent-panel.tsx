"use client";

import Link from "next/link";
import { useId, useRef, useState, type PointerEvent } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  consentSignatureHeight,
  consentSignatureWidth,
} from "~/lib/consent-signature";
import { api, type RouterOutputs } from "~/trpc/react";

type Consent = RouterOutputs["clinicalAdoption"]["consents"][number];

function SignaturePad({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<number | null>(null);
  const moved = useRef(false);

  function position(event: PointerEvent<HTMLCanvasElement>) {
    const { left, top, width, height } =
      event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - left) * event.currentTarget.width) / width,
      y: ((event.clientY - top) * event.currentTarget.height) / height,
    };
  }

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    if (drawing.current !== event.pointerId) return;
    drawing.current = null;
    if (moved.current) onChange(event.currentTarget.toDataURL("image/png"));
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{label}</p>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={!value}
          onClick={() => {
            const canvas = canvasRef.current;
            canvas
              ?.getContext("2d")
              ?.clearRect(0, 0, canvas.width, canvas.height);
            onChange("");
          }}
        >
          Borrar firma
        </Button>
      </div>
      <canvas
        ref={canvasRef}
        width={consentSignatureWidth}
        height={consentSignatureHeight}
        aria-label={label}
        className="border-border w-full touch-none rounded-lg border bg-white"
        onPointerDown={(event) => {
          if (event.button !== 0 || drawing.current !== null) return;
          const context = event.currentTarget.getContext("2d");
          if (!context) return;
          const { x, y } = position(event);
          event.currentTarget.setPointerCapture(event.pointerId);
          drawing.current = event.pointerId;
          moved.current = false;
          context.beginPath();
          context.moveTo(x, y);
        }}
        onPointerMove={(event) => {
          if (drawing.current !== event.pointerId) return;
          const context = event.currentTarget.getContext("2d");
          if (!context) return;
          const { x, y } = position(event);
          context.lineWidth = 3;
          context.lineCap = "round";
          context.lineJoin = "round";
          context.strokeStyle = "#18181b";
          context.lineTo(x, y);
          context.stroke();
          context.beginPath();
          context.moveTo(x, y);
          moved.current = true;
        }}
        onPointerUp={finish}
        onLostPointerCapture={finish}
        onPointerCancel={finish}
      />
      <p className="text-muted-foreground text-xs" aria-live="polite">
        {value ? "Firma capturada" : "Firma con el dedo o el cursor"}
      </p>
    </div>
  );
}

function ConsentSigningForm({
  consent,
  onSigned,
}: {
  consent: Consent;
  onSigned: () => void;
}) {
  const [patientSignature, setPatientSignature] = useState("");
  const [doctorSignature, setDoctorSignature] = useState("");
  const [witnesses, setWitnesses] = useState<
    { name: string; signature: string }[]
  >([]);
  const [confirmed, setConfirmed] = useState(false);
  const confirmId = useId();
  const utils = api.useUtils();
  const sign = api.clinicalAdoption.signConsent.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.clinicalAdoption.consents.invalidate({
          patientId: consent.patientId,
        }),
        utils.clinical.patientTimeline.invalidate({
          patientId: consent.patientId,
        }),
      ]);
      onSigned();
      toast.success("Consentimiento firmado y guardado");
    },
  });
  const ready =
    confirmed &&
    patientSignature &&
    doctorSignature &&
    witnesses.every(
      ({ name, signature }) => name.trim().length >= 2 && signature,
    );
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !sign.isPending)
          sign.mutate({
            consentId: consent.id,
            patientSignature,
            doctorSignature,
            witnesses,
          });
      }}
    >
      <fieldset disabled={sign.isPending} className="space-y-4">
        <div className="border-border bg-card space-y-2 rounded-lg border p-4 text-sm">
          <p className="font-medium">{consent.clinicName}</p>
          <p>
            {consent.location} · {consent.issuedOn}
          </p>
          <p>Procedimiento: {consent.procedure}</p>
          <p className="wrap-break-word whitespace-pre-wrap">{consent.body}</p>
        </div>
        <SignaturePad
          label={`Firma del paciente · ${consent.patientName}`}
          value={patientSignature}
          onChange={setPatientSignature}
        />
        <SignaturePad
          label={`Firma del médico · ${consent.doctorName}`}
          value={doctorSignature}
          onChange={setDoctorSignature}
        />
        {witnesses.map((witness, index) => (
          <div
            key={index}
            className="border-border space-y-2 rounded-lg border p-3"
          >
            <div className="flex flex-wrap items-end gap-2">
              <div className="grow space-y-2">
                <Label htmlFor={`${confirmId}-witness-${index}`}>
                  Nombre del testigo {index + 1}
                </Label>
                <Input
                  id={`${confirmId}-witness-${index}`}
                  maxLength={180}
                  value={witness.name}
                  onChange={(event) =>
                    setWitnesses(
                      witnesses.map((item, i) =>
                        i === index
                          ? { ...item, name: event.target.value }
                          : item,
                      ),
                    )
                  }
                />
              </div>
              {index === witnesses.length - 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setWitnesses(witnesses.slice(0, -1))}
                >
                  Quitar testigo
                </Button>
              )}
            </div>
            <SignaturePad
              label={`Firma del testigo ${index + 1}`}
              value={witness.signature}
              onChange={(signature) =>
                setWitnesses(
                  witnesses.map((item, i) =>
                    i === index ? { ...item, signature } : item,
                  ),
                )
              }
            />
          </div>
        ))}
        {witnesses.length < 2 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setWitnesses([...witnesses, { name: "", signature: "" }])
            }
          >
            Agregar testigo
          </Button>
        )}
        <div className="flex items-start gap-2">
          <Checkbox
            id={confirmId}
            checked={confirmed}
            onCheckedChange={(checked) => setConfirmed(checked === true)}
          />
          <Label htmlFor={confirmId} className="leading-5">
            Confirmo que se revisó el contenido y que cada persona trazó su
            firma.
          </Label>
        </div>
      </fieldset>
      {sign.error && (
        <p role="alert" className="text-sm">
          {sign.error.message}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={!ready || sign.isPending}>
          {sign.isPending ? "Guardando firmas…" : "Firmar y guardar PDF"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ConsentDraftForm({
  patientId,
  encounters,
  currentEncounterId,
  onCreated,
}: {
  patientId: string;
  encounters: {
    id: string;
    encounterAt: Date;
    chiefComplaint: string | null;
  }[];
  currentEncounterId?: string;
  onCreated: (consent: Consent) => void;
}) {
  const templates = api.clinicalAdoption.consentTemplates.useQuery();
  const [templateId, setTemplateId] = useState("");
  const [encounterId, setEncounterId] = useState(currentEncounterId ?? "none");
  const [procedure, setProcedure] = useState("");
  const [location, setLocation] = useState("");
  const utils = api.useUtils();
  const create = api.clinicalAdoption.createConsent.useMutation({
    onSuccess: async (consent) => {
      await utils.clinicalAdoption.consents.invalidate({ patientId });
      onCreated(consent);
    },
  });

  if (templates.isLoading)
    return <p className="text-sm">Cargando plantillas…</p>;
  if (templates.isError)
    return (
      <Button type="button" onClick={() => void templates.refetch()}>
        Reintentar cargar plantillas
      </Button>
    );
  if (!templates.data?.length)
    return (
      <p className="text-sm">
        Crea una plantilla de consentimiento en{" "}
        <Link
          href="/dashboard/workspace#consent-template-settings"
          className="underline"
        >
          Consultorio
        </Link>
        .
      </p>
    );
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (create.isPending) return;
        create.mutate({
          patientId,
          templateId,
          encounterId: encounterId === "none" ? undefined : encounterId,
          location,
          procedure,
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="new-consent-template">Plantilla</Label>
        <Select value={templateId} onValueChange={setTemplateId}>
          <SelectTrigger id="new-consent-template">
            <SelectValue placeholder="Selecciona una plantilla" />
          </SelectTrigger>
          <SelectContent>
            {templates.data.map(({ id, title }) => (
              <SelectItem key={id} value={id}>
                {title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-consent-encounter">Consulta vinculada</Label>
        <Select value={encounterId} onValueChange={setEncounterId}>
          <SelectTrigger id="new-consent-encounter">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sin consulta vinculada</SelectItem>
            {encounters.map(({ id, encounterAt, chiefComplaint }) => (
              <SelectItem key={id} value={id}>
                {encounterAt.toLocaleString("es-MX")} ·{" "}
                {chiefComplaint || "Consulta"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-consent-location">Lugar de emisión</Label>
        <Input
          required
          id="new-consent-location"
          value={location}
          maxLength={240}
          onChange={(event) => setLocation(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-consent-procedure">Procedimiento autorizado</Label>
        <Input
          required
          id="new-consent-procedure"
          value={procedure}
          maxLength={240}
          onChange={(event) => setProcedure(event.target.value)}
        />
      </div>
      {create.error && (
        <p role="alert" className="text-sm">
          {create.error.message}
        </p>
      )}
      <DialogFooter>
        <Button
          type="submit"
          disabled={
            !templateId ||
            !location.trim() ||
            !procedure.trim() ||
            create.isPending
          }
        >
          {create.isPending ? "Generando…" : "Generar consentimiento"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ConsentPanel({
  patientId,
  encounters,
  currentEncounterId,
}: {
  patientId: string;
  encounters: {
    id: string;
    encounterAt: Date;
    chiefComplaint: string | null;
  }[];
  currentEncounterId?: string;
}) {
  const consents = api.clinicalAdoption.consents.useQuery({ patientId });
  const [newOpen, setNewOpen] = useState(false);
  const [draft, setDraft] = useState<Consent | null>(null);

  return (
    <section className="border-border bg-card space-y-4 rounded-lg border p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Consentimientos informados</h2>
        <Dialog open={newOpen} onOpenChange={setNewOpen}>
          <DialogTrigger asChild>
            <Button type="button" size="sm" variant="outline">
              Nuevo consentimiento
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Nuevo consentimiento informado</DialogTitle>
              <DialogDescription>
                Genera el documento para revisarlo con el paciente antes de
                firmar.
              </DialogDescription>
            </DialogHeader>
            <ConsentDraftForm
              patientId={patientId}
              encounters={encounters}
              currentEncounterId={currentEncounterId}
              onCreated={(consent) => {
                setNewOpen(false);
                setDraft(consent);
              }}
            />
          </DialogContent>
        </Dialog>
      </div>
      {consents.isLoading && (
        <p className="text-muted-foreground text-sm">
          Cargando consentimientos…
        </p>
      )}
      {consents.isError && (
        <Button
          variant="ghost"
          type="button"
          onClick={() => void consents.refetch()}
        >
          Reintentar cargar consentimientos
        </Button>
      )}
      {consents.data?.length === 0 && (
        <p className="text-muted-foreground text-sm">
          Sin consentimientos registrados.
        </p>
      )}
      <ul className="divide-border divide-y">
        {consents.data?.map((consent) => (
          <li
            key={consent.id}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <div className="text-sm">
              <div className="font-medium">{consent.title}</div>
              <span className="text-muted-foreground">
                {consent.issuedOn} ·{" "}
                {consent.signedAt ? "Firmado" : "Pendiente de firma"}
              </span>
            </div>
            {consent.pdfFileId ? (
              <Button asChild size="sm" variant="outline">
                <a href={`/api/clinical/files/${consent.pdfFileId}`}>
                  Descargar PDF
                </a>
              </Button>
            ) : (
              <Dialog
                open={draft?.id === consent.id}
                onOpenChange={(open) => setDraft(open ? consent : null)}
              >
                <DialogTrigger asChild>
                  <Button type="button" size="sm" variant="outline">
                    Revisar y firmar
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
                  <DialogHeader>
                    <DialogTitle>{consent.title}</DialogTitle>
                    <DialogDescription>
                      Revisa el documento y captura las firmas. Una vez firmado,
                      el documento queda cerrado.
                    </DialogDescription>
                  </DialogHeader>
                  <ConsentSigningForm
                    consent={consent}
                    onSigned={() => setDraft(null)}
                  />
                </DialogContent>
              </Dialog>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
