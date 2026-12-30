"use client";

import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import DashboardWrapper from "~/components/auth/DashboardWrapper";
import { DocumentDownloadButton } from "~/components/clinical/document-download-button";
import { ProductShell } from "~/components/shell/product-shell";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { api } from "~/trpc/react";
import { MedicalProfile } from "../_components/medical-profile";
import { LoadProblem, PatientPage } from "../_components/patient-page";

const views = ["perfil", "consultas", "recetas"];
const dateLabel = (value: Date | string) =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "long" }).format(
    new Date(value),
  );

export default function MedicalHistoryPage() {
  return (
    <DashboardWrapper allowedRoles={["PATIENT"]}>
      <ProductShell role="PATIENT">
        <Suspense fallback={null}>
          <MedicalHistoryView />
        </Suspense>
      </ProductShell>
    </DashboardWrapper>
  );
}

function MedicalHistoryView() {
  const pathname = usePathname();
  const requested = useSearchParams().get("vista") ?? "";
  const view = views.includes(requested) ? requested : "perfil";
  const profile = api.auth.getProfile.useQuery();
  const patientId = profile.data?.result?.patient?.id;
  const history = api.patients.getMedicalHistory.useQuery(
    { patientId: patientId ?? "" },
    { enabled: Boolean(patientId) },
  );
  const records = api.clinical.mySignedRecords.useQuery(undefined, {
    enabled: Boolean(patientId),
  });
  const profileFailed = profile.isError || Boolean(profile.data?.error);
  const retry = () => {
    void profile.refetch();
    if (patientId) {
      void history.refetch();
      void records.refetch();
    }
  };
  const problem = (text: string) => (
    <LoadProblem
      action={
        <Button variant="outline" onClick={retry}>
          Reintentar
        </Button>
      }
    >
      {text}
    </LoadProblem>
  );
  const recordsState =
    profileFailed || records.isError || records.data?.error ? (
      problem("No pudimos cargar tus registros.")
    ) : !records.data ? (
      <LoadingCards />
    ) : null;
  const encounters = records.data?.result?.encounters ?? [];
  const prescriptions = records.data?.result?.prescriptions ?? [];

  return (
    <PatientPage title="Mi historial médico">
      <Tabs
        value={view}
        onValueChange={(next) =>
          window.history.replaceState(null, "", `${pathname}?vista=${next}`)
        }
        className="gap-4"
      >
        <TabsList className="w-full">
          <TabsTrigger value="perfil" className="px-2">
            Mi perfil
          </TabsTrigger>
          <TabsTrigger value="consultas" className="px-2">
            Consultas
          </TabsTrigger>
          <TabsTrigger value="recetas" className="px-2">
            Recetas
          </TabsTrigger>
        </TabsList>

        <TabsContent value="perfil">
          {profileFailed || history.isError || history.data?.error ? (
            problem("No pudimos cargar tu perfil médico.")
          ) : !history.data || !patientId ? (
            <LoadingCards />
          ) : (
            <MedicalProfile
              patientId={patientId}
              history={history.data.result}
            />
          )}
        </TabsContent>

        <TabsContent value="consultas" className="space-y-3">
          {recordsState ??
            (encounters.length ? (
              encounters.map((encounter) => (
                <Card key={encounter.id} className="gap-3 rounded-3xl p-5">
                  <div>
                    <h2 className="text-base font-semibold">
                      {dateLabel(encounter.encounterAt)}
                    </h2>
                    <p className="text-muted-foreground text-sm leading-6">
                      {encounter.doctor.user.name} ·{" "}
                      {encounter.doctor.specialty}
                      {" · "}
                      {encounter.clinic.name}
                    </p>
                  </div>
                  <p
                    className={`text-sm leading-6 break-words whitespace-pre-wrap ${encounter.patientSummary ? "" : "text-muted-foreground"}`}
                  >
                    {encounter.patientSummary ??
                      "Tu doctor no agregó un resumen en esta consulta."}
                  </p>
                </Card>
              ))
            ) : (
              <p className="text-muted-foreground py-4 text-sm leading-6">
                Aquí verás el resumen que tu doctor comparte al cerrar cada
                consulta.
              </p>
            ))}
        </TabsContent>

        <TabsContent value="recetas" className="space-y-3">
          {recordsState ??
            (prescriptions.length ? (
              prescriptions.map((prescription) => (
                <Card key={prescription.id} className="gap-3 rounded-3xl p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold">
                        {dateLabel(prescription.issuedAt)}
                      </h2>
                      <p className="text-muted-foreground text-sm leading-6">
                        {prescription.doctor.user.name} ·{" "}
                        {prescription.clinic.name}
                      </p>
                    </div>
                    {prescription.voidedAt && (
                      <Badge variant="outline">Anulada</Badge>
                    )}
                  </div>
                  {prescription.voidReason && (
                    <p className="bg-muted rounded-xl px-4 py-3 text-sm leading-6">
                      No la uses. Motivo: {prescription.voidReason}
                    </p>
                  )}
                  <ul
                    className={`divide-border divide-y ${prescription.voidedAt ? "text-muted-foreground" : ""}`}
                  >
                    {prescription.medications.map((medication) => (
                      <li
                        key={medication.id}
                        className="py-2.5 text-sm leading-6 break-words first:pt-0 last:pb-0"
                      >
                        <strong className="font-semibold">
                          {medication.name}
                        </strong>
                        <span className="block">
                          {[
                            medication.dose,
                            medication.frequency,
                            medication.route,
                            medication.duration,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {medication.notes && (
                          <span className="text-muted-foreground block whitespace-pre-wrap">
                            {medication.notes}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {prescription.instructions && (
                    <p className="border-border border-t pt-3 text-sm leading-6 whitespace-pre-wrap">
                      {prescription.instructions}
                    </p>
                  )}
                  <DocumentDownloadButton
                    id={prescription.id}
                    kind="prescriptions"
                  />
                </Card>
              ))
            ) : (
              <p className="text-muted-foreground py-4 text-sm leading-6">
                Aquí verás las recetas que emitan tus doctores.
              </p>
            ))}
        </TabsContent>
      </Tabs>
    </PatientPage>
  );
}

function LoadingCards() {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">Cargando…</span>
      <Skeleton className="h-16 rounded-xl" />
      <Skeleton className="h-80 rounded-3xl" />
    </div>
  );
}
