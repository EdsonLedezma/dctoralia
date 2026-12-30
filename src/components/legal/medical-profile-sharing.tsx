"use client";

import Link from "next/link";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { api } from "~/trpc/react";

const SECTION_ID = "perfil-medico";

/** Shown wherever the patient reads or edits their own medical profile. */
export function MedicalProfileVisibilityNote() {
  return (
    <p className="border-border bg-card text-muted-foreground rounded-xl border px-4 py-3 text-sm leading-6">
      Tus doctores ven esta información.{" "}
      <Link
        href={`/patient/privacidad#${SECTION_ID}`}
        className="text-foreground font-medium underline underline-offset-4"
      >
        Elegir quién la ve
      </Link>
    </p>
  );
}

/** The profile is visible to every clinic until the patient hides it. */
export function MedicalProfileSharing() {
  const utils = api.useUtils();
  const sharing = api.patients.listMedicalHistorySharing.useQuery();
  const update = api.patients.setMedicalHistorySharing.useMutation({
    onSuccess: async (response, { granted }) => {
      if (response.error) {
        toast.error(response.message);
        return;
      }
      await utils.patients.listMedicalHistorySharing.invalidate();
      toast.success(
        granted
          ? "El consultorio ya ve tu perfil médico"
          : "Ocultaste tu perfil médico a este consultorio",
      );
    },
    onError: () =>
      toast.error("No pudimos guardar el cambio. Intenta otra vez."),
  });
  const clinics = sharing.data?.result;
  return (
    <Card id={SECTION_ID} className="scroll-mt-20">
      <CardHeader>
        <CardTitle>Quién ve tu perfil médico</CardTitle>
        <p className="text-muted-foreground text-sm">
          Tus alergias, medicamentos y antecedentes son visibles para todos tus
          consultorios. Puedes ocultarlos a cualquiera.
        </p>
      </CardHeader>
      <CardContent>
        {sharing.isLoading ? (
          <p role="status" className="text-muted-foreground text-sm">
            Cargando consultorios…
          </p>
        ) : !clinics ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 text-sm"
          >
            No pudimos cargar tus consultorios.
            <Button variant="outline" onClick={() => void sharing.refetch()}>
              Reintentar
            </Button>
          </div>
        ) : !clinics.length ? (
          <p className="text-muted-foreground text-sm">
            Aún no tienes consultorios en tu cuenta.
          </p>
        ) : (
          <ul className="divide-border divide-y">
            {clinics.map((clinic) => (
              <li
                key={clinic.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{clinic.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {clinic.isGranted ? "Visible" : "Oculto"}
                  </p>
                </div>
                <Button
                  variant="outline"
                  disabled={update.isPending}
                  aria-label={`${clinic.isGranted ? "Ocultar mi perfil a" : "Mostrar mi perfil a"} ${clinic.name}`}
                  onClick={() =>
                    update.mutate({
                      clinicId: clinic.id,
                      granted: !clinic.isGranted,
                    })
                  }
                >
                  {clinic.isGranted ? "Ocultar" : "Mostrar"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
