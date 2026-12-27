"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { api } from "~/trpc/react";

export function CalendarSubscription() {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [confirmRotation, setConfirmRotation] = useState(false);
  const status = api.clinicalAdoption.calendarStatus.useQuery(undefined, {
    enabled: open,
  });
  const utils = api.useUtils();
  const rotate = api.clinicalAdoption.rotateCalendar.useMutation({
    onSuccess: async ({ path }) => {
      setUrl(new URL(path, window.location.origin).href);
      setConfirmRotation(false);
      await utils.clinicalAdoption.calendarStatus.invalidate();
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (rotate.isPending && !next) return;
        setOpen(next);
        if (!next) {
          setConfirmRotation(false);
          setUrl("");
          rotate.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          Suscribirme en mi calendario
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Suscribirme en mi calendario</DialogTitle>
          <DialogDescription>
            Agrega las citas de los próximos 90 días con las iniciales del
            paciente y el consultorio.
          </DialogDescription>
        </DialogHeader>
        <ol className="space-y-2 text-sm">
          <li>
            <strong>Google Calendar.</strong> En una computadora, elige Otros
            calendarios → Desde URL y pega el enlace.
          </li>
          <li>
            <strong>iPhone.</strong> En Calendario, toca Calendarios → Agregar
            calendario → Agregar calendario de suscripción y pega el enlace.
          </li>
        </ol>
        {status.isLoading && (
          <p className="text-muted-foreground text-sm">Cargando suscripción…</p>
        )}
        {status.isError && (
          <Button
            type="button"
            variant="outline"
            onClick={() => void status.refetch()}
          >
            Reintentar
          </Button>
        )}
        {url && (
          <div className="space-y-2">
            <Label htmlFor="calendar-subscription-url">Enlace secreto</Label>
            <div className="flex gap-2">
              <Input
                id="calendar-subscription-url"
                value={url}
                readOnly
                onFocus={(event) => event.target.select()}
              />
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    toast.success("Enlace copiado");
                  } catch {
                    toast.error("Selecciona y copia el enlace manualmente.");
                  }
                }}
              >
                Copiar
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">
              Guarda el enlace antes de cerrar. Cualquier persona con el enlace
              puede suscribirse.
            </p>
          </div>
        )}
        {status.data !== undefined &&
          (confirmRotation ? (
            <div className="space-y-2">
              <p className="text-sm">
                El enlace anterior dejará de funcionar. Vuelve a suscribirte con
                el enlace nuevo.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={rotate.isPending}
                  onClick={() => rotate.mutate()}
                >
                  Generar enlace nuevo
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={rotate.isPending}
                  onClick={() => setConfirmRotation(false)}
                >
                  Volver
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant={status.data ? "outline" : "default"}
              disabled={rotate.isPending}
              onClick={() => {
                if (status.data) setConfirmRotation(true);
                else rotate.mutate();
              }}
            >
              {status.data ? "Regenerar enlace" : "Generar enlace"}
            </Button>
          ))}
        {rotate.error && (
          <p className="text-sm" role="alert">
            {rotate.error.message}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
