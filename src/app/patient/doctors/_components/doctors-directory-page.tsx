"use client";
import { ProductShell } from "~/components/shell/product-shell";
import { DoctorsDirectory } from "~/components/doctors/doctors-directory";
import { MyDoctorsList } from "~/components/operations/my-doctors";
import { Card } from "~/components/ui/card";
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
  // Without doctors yet, the search is the whole point of this screen.
  if (mine.data && !mine.data.error && !doctors.length) return null;
  return (
    <section
      aria-labelledby="my-doctors-title"
      className="bg-background text-foreground px-4 pt-5 sm:px-8 sm:pt-8"
    >
      <div className="mx-auto max-w-5xl">
        <h2
          id="my-doctors-title"
          className="mb-2 text-lg font-semibold tracking-tight"
        >
          Mis doctores
        </h2>
        <Card className="gap-0 rounded-3xl p-0">
          {mine.isLoading ? (
            <Skeleton className="m-4 h-11" />
          ) : mine.isError || mine.data?.error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 p-4 text-sm"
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
          ) : (
            <MyDoctorsList doctors={doctors} />
          )}
        </Card>
      </div>
    </section>
  );
}
