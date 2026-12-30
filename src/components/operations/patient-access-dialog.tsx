"use client";

import { useState } from "react";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { api } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";
import {
  PortalInvitationResult,
  type PortalInvitation,
} from "./portal-invitation-result";

export type PatientAccess = {
  patientId: string;
  doctorId: string;
  name: string;
  isPatient: boolean;
  portalActive: boolean;
  invited: boolean;
};

/** The next step for this person, or null when they already have access. */
export function patientAccessLabel(
  access: Pick<PatientAccess, "isPatient" | "portalActive" | "invited">,
) {
  if (!access.isPatient) return "Convertir en paciente";
  if (access.portalActive) return null;
  return access.invited ? "Reenviar enlace" : "Invitar al portal";
}

export function PatientAccessDialog({
  target,
  onClose,
}: {
  target: PatientAccess | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        {target && (
          <AccessForm
            key={target.patientId}
            target={target}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AccessForm({
  target,
  onClose,
}: {
  target: PatientAccess;
  onClose: () => void;
}) {
  // The lists refresh behind the dialog; keep what the person opened.
  const [{ patientId, doctorId, name, isPatient, portalActive, invited }] =
    useState(target);
  const [sendInvitation, setSendInvitation] = useState(!portalActive);
  const [contactConsent, setContactConsent] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ invitation: PortalInvitation | null }>();
  const adopt = api.patients.adopt.useMutation();
  const invite = api.patients.invite.useMutation();
  const utils = api.useUtils();
  const pending = adopt.isPending || invite.isPending;
  const title =
    patientAccessLabel({ isPatient, portalActive, invited }) ?? "Acceso activo";

  async function submit() {
    setError("");
    try {
      setDone(
        unwrapTrpcResult(
          isPatient
            ? await invite.mutateAsync({ patientId, doctorId, contactConsent })
            : await adopt.mutateAsync({
                patientId,
                doctorId,
                contactConsent,
                sendInvitation,
              }),
        ),
      );
      void utils.appointments.listMine.invalidate();
      void utils.doctor.getMyPatients.invalidate();
      void utils.guestBooking.contacts.invalidate();
      void utils.clinical.patientTimeline.invalidate({ patientId });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No se pudo completar.",
      );
    }
  }

  if (done)
    return (
      <>
        <DialogHeader>
          <DialogTitle>
            {isPatient ? "Invitación al portal" : `${name} ya es tu paciente`}
          </DialogTitle>
          <DialogDescription>
            {done.invitation?.status === "LINK" ||
            done.invitation?.status === "QUEUED"
              ? "Con el enlace crea su contraseña y entra con su correo."
              : portalActive
                ? "Ya tiene cuenta: verá al doctor en su portal."
                : "Puedes invitarle al portal cuando quieras."}
          </DialogDescription>
        </DialogHeader>
        {done.invitation && (
          <PortalInvitationResult
            invitation={done.invitation}
            patientName={name}
          />
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={onClose}
          >
            Listo
          </Button>
        </DialogFooter>
      </>
    );

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending) void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {isPatient
            ? `${name} recibirá un enlace para crear su contraseña.`
            : `${name} quedará en tu lista de pacientes.`}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1">
        {!isPatient && !portalActive && (
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <Checkbox
              checked={sendInvitation}
              disabled={pending}
              onCheckedChange={(value) => setSendInvitation(value === true)}
            />
            Enviar enlace para crear su contraseña
          </label>
        )}
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <Checkbox
            checked={contactConsent}
            disabled={pending}
            onCheckedChange={(value) => setContactConsent(value === true)}
          />
          Me autorizó enviarle mensajes por WhatsApp
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={pending}
          onClick={onClose}
        >
          Volver
        </Button>
        <Button type="submit" className="min-h-11" disabled={pending}>
          {pending ? "Guardando…" : title}
        </Button>
      </DialogFooter>
    </form>
  );
}
