"use client";

import { Sparkles } from "lucide-react";
import { Button } from "~/components/ui/button";
import { NotificationBell } from "~/components/notifications/notification-bell";
import { ValidationFeedback } from "~/components/validation/validation-feedback";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";

/** What the assistant will do. It is a preview; nothing is connected yet. */
function AgentPreview() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="gap-2 px-2 text-xs"
          aria-label="Conoce la visión del agente de Docallia"
        >
          <Sparkles className="size-4" aria-hidden="true" />
          Agente
          <span className="border-border rounded-full border px-1.5 py-0.5 text-[10px] font-normal">
            Próximamente
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Tu consultorio, con más claridad</DialogTitle>
          <DialogDescription className="pt-2 leading-7">
            Docallia busca unir tu agenda, los avisos por WhatsApp y los
            expedientes para que tú y recepción trabajen en el mismo lugar. Más
            adelante, este agente te ayudará a entender qué pasa en tu
            consultorio y qué requiere atención. Hoy estamos validando los
            flujos contigo: deja tus ideas o problemas en Feedback. Tus notas
            son visibles para todos los usuarios de prueba.
          </DialogDescription>
        </DialogHeader>
        <p className="text-muted-foreground text-xs">
          El agente todavía no está conectado y no consulta información clínica.
        </p>
      </DialogContent>
    </Dialog>
  );
}

export function WorkspaceDock({
  role,
  unreadCount,
  isReceptionist = false,
}: {
  role: "DOCTOR" | "PATIENT";
  unreadCount: number;
  isReceptionist?: boolean;
}) {
  return (
    <div className="workspace-dock border-border/60 bg-card text-muted-foreground hidden shrink-0 items-center justify-end gap-1 border-t px-3 py-1 md:flex">
      <ValidationFeedback />
      <NotificationBell role={role} unreadCount={unreadCount} />
      {role === "DOCTOR" && !isReceptionist && <AgentPreview />}
    </div>
  );
}

/** On a phone the same tools live in “Más”, as rows; the bell is in the header. */
export function WorkspaceMobileTools({
  role,
  isReceptionist = false,
}: {
  role: "DOCTOR" | "PATIENT";
  isReceptionist?: boolean;
}) {
  return (
    <div className="border-border text-muted-foreground grid gap-1 border-t pt-2 empty:hidden [&>button]:min-h-12 [&>button]:w-full [&>button]:justify-start [&>button]:gap-3 [&>button]:rounded-md [&>button]:px-3 [&>button]:text-sm [&>button]:font-normal [&>button>span]:inline">
      <ValidationFeedback />
      {role === "DOCTOR" && !isReceptionist && <AgentPreview />}
    </div>
  );
}
