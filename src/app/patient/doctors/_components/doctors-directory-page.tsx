"use client";
import { ProductShell } from "~/components/shell/product-shell";
import { DoctorsDirectory } from "~/components/doctors/doctors-directory";
import { MyDoctorsList } from "~/components/operations/my-doctors";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { api } from "~/trpc/react";
export function DoctorsDirectoryPage() {
  const query = api.doctor.getAll.useQuery();
  return (
    <ProductShell role="PATIENT">
      <MyDoctorsSection />
      <DoctorsDirectory
        doctors={query.data?.result ?? []}
        loading={query.isLoading}
        error={query.isError || Boolean(query.data?.error)}
        onRetry={() => void query.refetch()}
      />
    </ProductShell>
  );
}

function MyDoctorsSection() {
  const mine = api.patientDoctors.list.useQuery();
  const doctors = mine.data?.result ?? [];
  return (
    <section
      aria-labelledby="my-doctors-title"
      className="bg-background text-foreground px-5 pt-7 sm:px-8 sm:pt-10"
    >
      <div className="mx-auto max-w-5xl">
        <div className="border-border bg-card overflow-hidden rounded-3xl border">
          <h2
            id="my-doctors-title"
            className="px-5 py-4 text-lg font-semibold tracking-tight"
          >
            Mis doctores
          </h2>
          {mine.isLoading ? (
            <Skeleton className="mx-5 mb-5 h-12" />
          ) : mine.isError || mine.data?.error ? (
            <div
              role="alert"
              className="border-border flex flex-wrap items-center gap-3 border-t px-5 py-4 text-sm"
            >
              No pudimos cargar a tus doctores.
              <Button
                variant="outline"
                size="sm"
                onClick={() => void mine.refetch()}
              >
                Reintentar
              </Button>
            </div>
          ) : doctors.length ? (
            <MyDoctorsList doctors={doctors} />
          ) : (
            <p className="text-muted-foreground border-border border-t px-5 py-4 text-sm">
              Aún no tienes doctores. Aparecerán aquí cuando uno te agregue o
              cuando agendes una cita.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
