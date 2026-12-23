"use client";

import { useState } from "react";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { api, type RouterOutputs } from "~/trpc/react";

type PendingDoctor = RouterOutputs["doctorVerification"]["listPending"][number];

function ReviewCard({ doctor }: { doctor: PendingDoctor }) {
  const [note, setNote] = useState("");
  const utils = api.useUtils();
  const review = api.doctorVerification.review.useMutation({
    onSuccess: () => utils.doctorVerification.listPending.invalidate(),
    onError: (error) => {
      if (error.data?.code === "CONFLICT")
        void utils.doctorVerification.listPending.invalidate();
    },
  });
  function decide(decision: "VERIFIED" | "REJECTED") {
    review.mutate({
      doctorId: doctor.id,
      license: doctor.license,
      decision,
      note,
    });
  }

  return (
    <li className="bg-card text-card-foreground space-y-3 rounded-2xl border p-4">
      <div>
        <h2 className="font-semibold">{doctor.user.name}</h2>
        <p className="text-muted-foreground text-sm">{doctor.specialty}</p>
        <p className="mt-1 text-sm">Cédula {doctor.license}</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor={doctor.id}>Nota de revisión (opcional)</Label>
        <Textarea
          id={doctor.id}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          disabled={review.isPending}
        />
      </div>
      {review.error && (
        <p role="alert" className="text-sm">
          {review.error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={review.isPending}
          onClick={() => decide("VERIFIED")}
        >
          Aprobar cédula
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={review.isPending}
          onClick={() => decide("REJECTED")}
        >
          Rechazar cédula
        </Button>
      </div>
    </li>
  );
}

export function LicenseReviewQueue() {
  const pending = api.doctorVerification.listPending.useQuery();
  if (pending.isPending)
    return <p role="status">Cargando cédulas pendientes…</p>;
  if (pending.isError)
    return (
      <div className="space-y-2" role="alert">
        <p>No se pudieron cargar las cédulas pendientes.</p>
        <Button variant="outline" onClick={() => void pending.refetch()}>
          Reintentar
        </Button>
      </div>
    );
  if (!pending.data.length)
    return <p role="status">No hay cédulas pendientes.</p>;

  return (
    <ul className="space-y-3">
      {pending.data.map((doctor) => (
        <ReviewCard key={doctor.id} doctor={doctor} />
      ))}
    </ul>
  );
}
