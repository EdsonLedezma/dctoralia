import { Skeleton } from "~/components/ui/skeleton";
import { ServicePickerSkeleton } from "./_components/service-picker";

/** Same proportions as the first step, so nothing moves when it arrives. */
export default function BookingLoading() {
  return (
    <div className="bg-background min-h-dvh" aria-busy="true">
      <div className="border-border h-[calc(3.5rem+1px+env(safe-area-inset-top,0px))] border-b sm:h-[calc(5rem+1px)]" />
      <main className="mx-auto max-w-6xl px-4 pt-2 sm:px-8 sm:py-6">
        <div className="flex min-h-14 items-center gap-3 pl-11">
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <div className="w-full space-y-2">
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 pt-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="mb-6 h-1 rounded-full" />
          ))}
        </div>
        <Skeleton className="mt-6 mb-5 h-8 w-64 max-w-full" />
        <ServicePickerSkeleton />
      </main>
    </div>
  );
}
