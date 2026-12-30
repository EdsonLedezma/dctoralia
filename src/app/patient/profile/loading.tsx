import { Skeleton } from "~/components/ui/skeleton";

export default function PatientProfileLoading() {
  return (
    <div className="bg-background min-h-dvh px-4 pt-5 sm:px-8 sm:pt-8">
      <div role="status" className="mx-auto max-w-3xl space-y-5">
        <span className="sr-only">Cargando tu perfil…</span>
        <Skeleton className="h-11 w-36" />
        <Skeleton className="h-16 w-56 rounded-full" />
        <Skeleton className="h-64 rounded-3xl" />
        <Skeleton className="h-32 rounded-3xl" />
      </div>
    </div>
  );
}
