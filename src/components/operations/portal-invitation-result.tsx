"use client";

import { Check, Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import type { RouterOutputs } from "~/trpc/react";

export type PortalInvitation = NonNullable<
  RouterOutputs["patients"]["invite"]["result"]
>["invitation"];

const notices = {
  QUEUED:
    "Enviado por WhatsApp. El enlace para crear su contraseña dura 24 horas.",
  ACCOUNT_ACTIVE: "Esta persona ya tiene acceso. Entra con su cuenta.",
  PHONE_REQUIRED:
    "Agrega un teléfono válido con lada para poder enviar el enlace.",
  APP_URL_REQUIRED:
    "Falta configurar la dirección web de la plataforma. Avisa a soporte para poder generar enlaces.",
  DOCTOR_MUST_SHARE: "Pide al doctor que comparta el enlace desde su cuenta.",
  TOO_SOON:
    "Ya generamos un enlace hace un momento. Espera un minuto para crear otro.",
  LIMIT_REACHED:
    "Llegaste al máximo de 5 enlaces en 24 horas para esta persona. Inténtalo mañana.",
} as const;

/** Tells staff what happened with an invitation and, if needed, lets them share it. */
export function PortalInvitationResult({
  invitation,
  patientName,
}: {
  invitation: PortalInvitation;
  patientName: string;
}) {
  if (invitation.status !== "LINK")
    return (
      <p
        role="status"
        className="border-border bg-muted flex items-start gap-2 rounded-2xl border p-4 text-sm"
      >
        {invitation.status === "QUEUED" && (
          <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
        )}
        {notices[invitation.status]}
      </p>
    );

  const { url, phone } = invitation;
  const text = `Hola, ${patientName}. Crea tu contraseña para ver tus citas y tu información: ${url}`;
  return (
    <div
      role="status"
      className="border-border bg-muted space-y-3 rounded-2xl border p-4 text-sm"
    >
      <p>
        El enlace para crear su contraseña está listo. Compártelo solo con{" "}
        {patientName}.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild className="min-h-11">
          <a
            href={`https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle className="size-4" />
            Abrir WhatsApp
          </a>
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() =>
            void navigator.clipboard.writeText(url).then(
              () => toast.success("Enlace copiado"),
              () => toast.error("No se pudo copiar. Usa Abrir WhatsApp."),
            )
          }
        >
          <Copy className="size-4" />
          Copiar enlace
        </Button>
      </div>
      <p className="text-muted-foreground">
        Vence en 24 horas y sirve una sola vez. Si generas otro, este deja de
        funcionar.
      </p>
    </div>
  );
}
