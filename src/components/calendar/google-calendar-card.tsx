"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, type RouterOutputs } from "~/trpc/react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

type Connection = NonNullable<
  NonNullable<RouterOutputs["googleCalendar"]["status"]>["connection"]
>;
type Calendars = RouterOutputs["googleCalendar"]["calendars"];

function ConnectButton({ reconnect = false }: { reconnect?: boolean }) {
  return (
    <form method="post" action="/api/integrations/google-calendar/connect">
      <Button type="submit">
        {reconnect ? "Volver a autorizar" : "Conectar Google Calendar"}
      </Button>
    </form>
  );
}

function OAuthMessage() {
  const outcome = useSearchParams().get("googleCalendar");
  if (!outcome) return null;
  if (outcome === "connected") return null;
  return (
    <p role="status" className="text-muted-foreground text-sm">
      {outcome === "account"
        ? "Desconecta la cuenta actual antes de vincular una cuenta distinta."
        : "No se completó la autorización. Vuelve a intentarlo."}
    </p>
  );
}

function Preferences({
  connection,
  calendars,
}: {
  connection: Connection;
  calendars: Calendars;
}) {
  const [destinationId, setDestination] = useState(connection.destinationId);
  const [sourceIds, setSources] = useState(connection.sourceIds);
  const utils = api.useUtils();
  const save = api.googleCalendar.save.useMutation({
    onSettled: () => utils.googleCalendar.status.invalidate(),
  });
  const writable = calendars.filter((calendar) => calendar.writable);
  const missingSources = sourceIds.filter(
    (id) => !calendars.some((calendar) => calendar.id === id),
  );
  const missingDestination =
    destinationId &&
    !writable.some((calendar) => calendar.id === destinationId);
  const options = [
    ...calendars.map(({ id, name }) => ({ id, name })),
    ...missingSources.map((id) => ({ id, name: "Calendario sin acceso" })),
  ];
  const dirty =
    destinationId !== connection.destinationId ||
    sourceIds.length !== connection.sourceIds.length ||
    sourceIds.some((id) => !connection.sourceIds.includes(id));

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ destinationId, sourceIds });
      }}
    >
      <div className="space-y-2">
        <label
          className="text-sm font-medium"
          htmlFor="google-calendar-destination"
        >
          Enviar citas a
        </label>
        <Select
          value={destinationId ? `calendar:${destinationId}` : "none"}
          onValueChange={(value) =>
            setDestination(
              value === "none" ? null : value.slice("calendar:".length),
            )
          }
        >
          <SelectTrigger
            id="google-calendar-destination"
            className="w-full max-w-md"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No enviar citas</SelectItem>
            {missingDestination && (
              <SelectItem value={`calendar:${destinationId}`} disabled>
                Calendario sin acceso
              </SelectItem>
            )}
            {writable.map(({ id, name, primary }) => (
              <SelectItem key={id} value={`calendar:${id}`}>
                {name}
                {primary ? " (principal)" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {connection.destinationId && (
          <p className="text-muted-foreground text-sm">
            Cambiar el destino mueve las citas enviadas. Si eliges «No enviar
            citas», se retiran del calendario.
          </p>
        )}
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">
          Bloquear horarios ocupados
        </legend>
        {options.length === 0 && (
          <p className="text-muted-foreground text-sm">
            No hay calendarios disponibles.
          </p>
        )}
        {options.map(({ id, name }) => {
          const checked = sourceIds.includes(id);
          return (
            <label
              key={id}
              className="flex min-h-9 items-center gap-2 text-sm pointer-coarse:min-h-11"
            >
              <Checkbox
                checked={checked}
                disabled={
                  save.isPending || (!checked && sourceIds.length >= 10)
                }
                onCheckedChange={(selected) =>
                  setSources((previous) =>
                    selected === true
                      ? [...previous, id]
                      : previous.filter((entry) => entry !== id),
                  )
                }
              />
              {name}
            </label>
          );
        })}
        <p className="text-muted-foreground text-sm">
          Selecciona hasta 10 calendarios. Docallia sincroniza los próximos 60
          días.
        </p>
      </fieldset>
      <Button
        type="submit"
        disabled={
          !dirty ||
          save.isPending ||
          !!missingDestination ||
          missingSources.length > 0
        }
      >
        {save.isPending ? "Guardando…" : "Guardar calendarios"}
      </Button>
      {save.error && (
        <p role="alert" className="text-sm">
          {save.error.message}
        </p>
      )}
    </form>
  );
}

function ConnectedCalendar({ connection }: { connection: Connection }) {
  const utils = api.useUtils();
  const [confirm, setConfirm] = useState(false);
  const calendars = api.googleCalendar.calendars.useQuery(undefined, {
    enabled: !connection.reauthorize,
    retry: false,
    staleTime: 60_000,
  });
  const disconnect = api.googleCalendar.disconnect.useMutation({
    onSuccess: async () => {
      setConfirm(false);
      await utils.googleCalendar.calendars.reset();
      await utils.googleCalendar.status.invalidate();
    },
  });
  const reauthorize =
    connection.reauthorize ||
    calendars.error?.data?.code === "PRECONDITION_FAILED";
  return (
    <>
      <div className="space-y-1 text-sm">
        <p className="break-all">Cuenta conectada · {connection.email}</p>
        <p className="text-muted-foreground">
          {connection.lastSyncedAt
            ? `Última sincronización · ${new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" }).format(connection.lastSyncedAt)}`
            : "Sin sincronización registrada"}
        </p>
        {connection.hasSyncError && !reauthorize && (
          <p role="status">
            Hubo un problema al sincronizar. Docallia volverá a intentarlo.
          </p>
        )}
      </div>
      {reauthorize ? (
        <>
          <p role="status" className="text-sm">
            La autorización venció o fue revocada. Vuelve a autorizar para
            continuar la sincronización.
          </p>
          <ConnectButton reconnect />
        </>
      ) : calendars.data ? (
        <Preferences
          key={JSON.stringify([connection.destinationId, connection.sourceIds])}
          connection={connection}
          calendars={calendars.data}
        />
      ) : calendars.error ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm">
            {calendars.error.message}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void calendars.refetch()}
          >
            Cargar calendarios de nuevo
          </Button>
        </div>
      ) : (
        <p role="status" className="text-muted-foreground text-sm">
          Cargando calendarios…
        </p>
      )}

      <AlertDialog
        open={confirm}
        onOpenChange={(open) => {
          if (!disconnect.isPending) {
            if (open) disconnect.reset();
            setConfirm(open);
          }
        }}
      >
        <AlertDialogTrigger asChild>
          <Button type="button" variant="outline">
            Desconectar
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desconectar Google Calendar?</AlertDialogTitle>
            <AlertDialogDescription>
              Se revocará el acceso y dejarán de bloquearse los horarios de
              Google. Las citas ya enviadas se quedan en Google Calendar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {disconnect.error && (
            <p role="alert" className="text-sm">
              {disconnect.error.message}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disconnect.isPending}>
              Cancelar
            </AlertDialogCancel>
            <Button
              disabled={disconnect.isPending}
              onClick={() => disconnect.mutate()}
            >
              {disconnect.isPending ? "Desconectando…" : "Desconectar"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function GoogleCalendarCard() {
  const { data } = api.googleCalendar.status.useQuery(undefined, {
    refetchInterval: 30_000,
  });
  if (!data) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Google Calendar</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Suspense fallback={null}>
          <OAuthMessage />
        </Suspense>
        {data.connection ? (
          <ConnectedCalendar connection={data.connection} />
        ) : (
          <>
            <p className="text-muted-foreground text-sm">
              Envía tus citas a Google Calendar y bloquea en Docallia las horas
              que ya tienes ocupadas.
            </p>
            <ConnectButton />
          </>
        )}
      </CardContent>
    </Card>
  );
}
