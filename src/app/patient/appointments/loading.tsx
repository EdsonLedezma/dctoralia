import { Skeleton } from "~/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="bg-background min-h-dvh px-4 pt-5 sm:px-8 sm:pt-8">
      <div role="status" className="mx-auto max-w-3xl space-y-5">
        <span className="sr-only">Cargando tus citas…</span>
        <div className="flex min-h-11 items-center justify-between">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-11 w-32 rounded-full" />
        </div>
        <Skeleton className="h-13 rounded-full" />
        <Skeleton className="h-[17.5rem] rounded-3xl" />
      </div>
    </div>
  );
}
