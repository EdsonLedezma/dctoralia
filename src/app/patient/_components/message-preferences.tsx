"use client";

import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { Switch } from "~/components/ui/switch";
import { api, type RouterInputs } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";
import { LoadProblem } from "./patient-page";

type Preference = RouterInputs["patients"]["setMessageReminderPreference"];

const purposeLabels: Record<string, string> = {
  APPOINTMENT_REMINDER: "Recordatorios de cita",
  FOLLOW_UP_REMINDER: "Seguimientos por vencer",
  WAITLIST_OFFER: "Lugares de lista de espera",
};
const channelLabels: Record<string, string> = {
  WHATSAPP: "WhatsApp",
  SMS: "SMS",
};

export function MessagePreferences() {
  const query = api.patients.listMessageReminderPreferences.useQuery();
  const save = api.patients.setMessageReminderPreference.useMutation();
  const clinics = query.data?.result ?? [];

  async function change(preference: Preference) {
    try {
      unwrapTrpcResult(await save.mutateAsync(preference));
      await query.refetch();
      toast.success(
        preference.enabled ? "Avisos activados" : "Avisos desactivados",
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo guardar la preferencia.",
      );
    }
  }

  return (
    <section aria-labelledby="messages-title" className="space-y-3 pt-2">
      <div>
        <h2
          id="messages-title"
          className="text-lg font-semibold tracking-tight"
        >
          Mensajes que recibes
        </h2>
        <p className="text-muted-foreground mt-1 text-sm leading-6">
          Tú eliges qué te avisa cada consultorio. Los mensajes no incluyen
          datos clínicos.
        </p>
      </div>
      {query.isLoading ? (
        <Skeleton className="h-60 rounded-3xl" />
      ) : query.isError || query.data?.error ? (
        <LoadProblem
          action={
            <Button variant="outline" onClick={() => void query.refetch()}>
              Reintentar
            </Button>
          }
        >
          No pudimos cargar tus preferencias.
        </LoadProblem>
      ) : clinics.length === 0 ? (
        <p className="text-muted-foreground text-sm leading-6">
          Aparecerán aquí cuando tengas un consultorio.
        </p>
      ) : (
        clinics.map((clinic) => {
          const channels = [...clinic.channels].reverse();
          return (
            <Card key={clinic.id} className="gap-0 rounded-3xl p-0">
              <div className="flex items-end gap-2 px-4 pt-4 pb-2 sm:px-5">
                <h3 className="min-w-0 flex-1 text-sm font-semibold break-words">
                  {clinic.name}
                </h3>
                {channels.map(({ channel }) => (
                  <span
                    key={channel}
                    aria-hidden="true"
                    className="text-muted-foreground w-16 shrink-0 text-center text-xs"
                  >
                    {channelLabels[channel]}
                  </span>
                ))}
              </div>
              {(channels[0]?.purposes ?? []).map(({ purpose }) => (
                <div
                  key={purpose}
                  className="border-border flex min-h-14 items-center gap-2 border-t px-4 sm:px-5"
                >
                  <span className="min-w-0 flex-1 text-sm leading-5">
                    {purposeLabels[purpose]}
                  </span>
                  {channels.map(({ channel, purposes }) => {
                    const enabled = Boolean(
                      purposes.find((item) => item.purpose === purpose)
                        ?.enabled,
                    );
                    return (
                      <span
                        key={channel}
                        className="flex w-16 shrink-0 justify-center"
                      >
                        <Switch
                          checked={enabled}
                          disabled={save.isPending}
                          aria-label={`${purposeLabels[purpose]} por ${channelLabels[channel]}, ${clinic.name}`}
                          onCheckedChange={(checked) =>
                            void change({
                              clinicId: clinic.id,
                              channel,
                              purpose,
                              enabled: checked,
                            })
                          }
                        />
                      </span>
                    );
                  })}
                </div>
              ))}
            </Card>
          );
        })
      )}
      <p className="text-muted-foreground text-xs leading-5">
        Se envían entre 9:00 y 19:00, hora del consultorio, cuando el servicio
        está habilitado.
      </p>
    </section>
  );
}
