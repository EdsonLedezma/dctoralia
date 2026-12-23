"use client";

import { useState } from "react";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { api, type RouterOutputs } from "~/trpc/react";

type PendingDoctor = RouterOutputs["doctorVerification"]["listPending"][number];

const sepResults: Record<string, string> = {
  MATCH: "Coincidencia exacta",
  PARTIAL: "El nombre o la profesión difieren",
  NOT_FOUND: "Cédula sin resultados",
  UNAVAILABLE: "Servicio no disponible",
  RATE_LIMIT: "Límite de consultas alcanzado",
  INVALID_LICENSE: "Formato de cédula inválido",
};

function ReviewCard({ doctor, sepEnabled }: { doctor: PendingDoctor; sepEnabled: boolean }) {
  const [note, setNote] = useState("");
  const utils = api.useUtils();
  const recheck = api.doctorVerification.recheckSep.useMutation({
    onSuccess: () => utils.doctorVerification.listPending.invalidate(),
  });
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
        {doctor.sepLookup && (
          <p className="text-muted-foreground text-sm">
            {doctor.sepLookup.source}:{" "}
            {sepResults[doctor.sepLookup.result] ?? doctor.sepLookup.result}
            {doctor.sepLookup.profession &&
              ` · Profesión registrada: ${doctor.sepLookup.profession}`}
            {" · "}
            {doctor.sepLookup.checkedAt.toLocaleString("es-MX")}
          </p>
        )}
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
        {sepEnabled && (
          <Button
            type="button"
            variant="outline"
            disabled={recheck.isPending || review.isPending}
            onClick={() => recheck.mutate({ doctorId: doctor.id })}
          >
            {recheck.isPending ? "Consultando SEP…" : "Reconsultar SEP"}
          </Button>
        )}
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
      {recheck.error && (
        <p role="alert" className="text-sm">
          {recheck.error.message}
        </p>
      )}
    </li>
  );
}

export function LicenseReviewQueue() {
  const pending = api.doctorVerification.listPending.useQuery();
  const sepEnabled = api.doctorVerification.sepEnabled.useQuery();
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
        <ReviewCard key={doctor.id} doctor={doctor} sepEnabled={sepEnabled.data ?? false} />
      ))}
    </ul>
  );
}
