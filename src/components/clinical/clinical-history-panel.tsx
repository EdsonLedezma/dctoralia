"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { clinicalHistoryFields } from "~/lib/clinical-history-fields";
import { api, type RouterOutputs } from "~/trpc/react";

type History = RouterOutputs["clinicalAdoption"]["history"]["history"];
type HistoryField = keyof typeof clinicalHistoryFields;
const fields = Object.entries(clinicalHistoryFields) as [
  HistoryField,
  string,
][];

function HistoryForm({
  history,
  patientId,
  onSaved,
}: {
  history: History;
  patientId: string;
  onSaved: () => void;
}) {
  const [values, setValues] = useState({
    familyHistory: history?.familyHistory ?? "",
    pathologicalHistory: history?.pathologicalHistory ?? "",
    nonPathologicalHistory: history?.nonPathologicalHistory ?? "",
    gynecologicHistory: history?.gynecologicHistory ?? "",
    presentIllness: history?.presentIllness ?? "",
    reviewOfSystems: history?.reviewOfSystems ?? "",
    physicalExamination: history?.physicalExamination ?? "",
  });
  const utils = api.useUtils();
  const save = api.clinicalAdoption.saveHistory.useMutation({
    onSuccess: (updated) => {
      utils.clinicalAdoption.history.setData(
        { patientId },
        { history: updated },
      );
      onSaved();
      toast.success("Historia clínica guardada");
    },
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ patientId, version: history?.version ?? 0, ...values });
      }}
    >
      <div className="grid max-h-[55dvh] gap-4 overflow-y-auto px-1 sm:grid-cols-2">
        {fields.map(([key, label]) => (
          <div key={key} className="space-y-2">
            <Label htmlFor={`history-${key}`}>{label}</Label>
            <Textarea
              id={`history-${key}`}
              value={values[key]}
              maxLength={12_000}
              rows={3}
              onChange={(event) =>
                setValues({ ...values, [key]: event.target.value })
              }
            />
          </div>
        ))}
      </div>
      {save.error && (
        <p className="text-sm" role="alert">
          {save.error.message}
        </p>
      )}
      <DialogFooter>
        {save.error?.data?.code === "CONFLICT" && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              void utils.clinicalAdoption.history.invalidate({ patientId });
              onSaved();
            }}
          >
            Ver versión actual
          </Button>
        )}
        <Button
          type="submit"
          disabled={
            save.isPending ||
            !Object.values(values).some((value) => value.trim())
          }
        >
          {save.isPending ? "Guardando…" : "Guardar historia clínica"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ClinicalHistoryPanel({ patientId }: { patientId: string }) {
  const query = api.clinicalAdoption.history.useQuery({ patientId });
  const [open, setOpen] = useState(false);
  const history = query.data?.history;

  return (
    <section className="border-border bg-card space-y-4 rounded-lg border p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Historia clínica del médico</h2>
        {query.data && !query.isError && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button type="button" variant="outline" size="sm">
                {history
                  ? "Editar historia clínica"
                  : "Registrar historia clínica"}
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>Historia clínica del médico</DialogTitle>
                <DialogDescription>
                  Registra los antecedentes, el interrogatorio y la exploración.
                </DialogDescription>
              </DialogHeader>
              <HistoryForm
                patientId={patientId}
                history={history ?? null}
                onSaved={() => setOpen(false)}
              />
            </DialogContent>
          </Dialog>
        )}
      </div>
      {query.isLoading && (
        <p className="text-muted-foreground text-sm">
          Cargando historia clínica…
        </p>
      )}
      {query.isError && (
        <p className="text-muted-foreground text-sm" role="alert">
          {query.error.message}{" "}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void query.refetch()}
          >
            Reintentar
          </Button>
        </p>
      )}
      {query.data && !history && (
        <p className="text-muted-foreground text-sm">
          Sin historia clínica registrada.
        </p>
      )}
      {history && (
        <>
          <p className="text-muted-foreground text-xs">
            Versión {history.version} · {history.updatedBy.name} ·{" "}
            {history.updatedAt.toLocaleDateString("es-MX")}
          </p>
          <dl className="grid gap-4 sm:grid-cols-2">
            {fields
              .filter(([field]) => history[field])
              .map(([field, label]) => (
                <div key={field} className="min-w-0 space-y-1">
                  <dt className="text-sm font-medium">{label}</dt>
                  <dd className="text-muted-foreground text-sm wrap-break-word whitespace-pre-wrap">
                    {history[field]}
                  </dd>
                </div>
              ))}
          </dl>
        </>
      )}
      <a
        className="text-sm underline underline-offset-4"
        href="#clinical-vital-signs"
      >
        Ver o registrar signos vitales
      </a>
    </section>
  );
}
