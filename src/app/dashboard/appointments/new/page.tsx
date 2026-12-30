import { Suspense } from "react";
import { NewAppointment } from "~/components/operations/new-appointment";

export default function Page() {
  return (
    <Suspense fallback={<p className="p-5 text-sm">Preparando agenda…</p>}>
      <NewAppointment />
    </Suspense>
  );
}
