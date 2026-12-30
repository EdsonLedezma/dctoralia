"use client";

import { useState, type ReactNode } from "react";
import { LockKeyhole, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { api, type RouterOutputs } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";

type History = NonNullable<
  RouterOutputs["patients"]["getBasicHistory"]["result"]
>;
type Own = History["own"];
type BloodType = NonNullable<NonNullable<Own>["bloodType"]>;

const bloodTypes: Record<BloodType, string> = {
  A_POS: "A+",
  A_NEG: "A−",
  B_POS: "B+",
  B_NEG: "B−",
  AB_POS: "AB+",
  AB_NEG: "AB−",
  O_POS: "O+",
  O_NEG: "O−",
};
const lists = [
  { key: "allergies", label: "Alergias" },
  { key: "medications", label: "Medicamentos" },
  { key: "chronicDiseases", label: "Padecimientos" },
  { key: "surgeries", label: "Cirugías" },
  { key: "immunizations", label: "Vacunas" },
] as const;

const formatDate = (value: Date) =>
  new Intl.DateTimeFormat("es-MX", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
const joined = (...parts: (string | null)[]) =>
  parts.filter(Boolean).join(" · ");

/** The patient's own profile next to what only this doctor keeps. */
export function BasicHistoryPanel({ patientId }: { patientId: string }) {
  const query = api.patients.getBasicHistory.useQuery({ patientId });
  const data = query.data?.result;

  if (query.isLoading)
    return (
      <section className="border-border bg-card rounded-lg border p-5">
        <p className="text-muted-foreground text-sm">Cargando antecedentes…</p>
      </section>
    );
  if (!data)
    return (
      <section
        role="alert"
        className="border-border bg-card space-y-2 rounded-lg border p-5 text-sm"
      >
        <p>No pudimos cargar los antecedentes.</p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => void query.refetch()}
        >
          Reintentar
        </Button>
      </section>
    );
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <PatientReport profile={data.patientProfile} hidden={data.hidden} />
      <OwnData patientId={patientId} own={data.own} />
    </div>
  );
}

function PatientReport({
  profile,
  hidden,
}: {
  profile: History["patientProfile"];
  hidden: boolean;
}) {
  return (
    <section className="border-border bg-card space-y-4 rounded-lg border p-5">
      <div>
        <h2 className="text-sm font-semibold">Lo que reportó el paciente</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          {profile
            ? `Actualizado el ${formatDate(profile.lastUpdated)}`
            : hidden
              ? "El paciente decidió no compartir su perfil con este consultorio."
              : "El paciente aún no llena su perfil."}
        </p>
      </div>
      {profile && (
        <>
          <div className="border-foreground/30 bg-muted flex items-start gap-3 rounded-2xl border p-4 text-sm">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold">Alergias</p>
              <p className="mt-1 wrap-break-word">
                {profile.allergies.join(", ") || "No reportó alergias"}
              </p>
            </div>
          </div>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <Entry label="Tipo de sangre">
              {profile.bloodType && bloodTypes[profile.bloodType]}
            </Entry>
            {lists.slice(1).map(({ key, label }) => (
              <Entry key={key} label={label}>
                {profile[key].join(", ")}
              </Entry>
            ))}
            <Entry label="Estatura y peso">
              {joined(profile.height, profile.weight)}
            </Entry>
            <Entry label="Contacto de emergencia">
              {joined(
                profile.emergencyName,
                profile.emergencyRelation,
                profile.emergencyPhone,
              )}
            </Entry>
            <Entry label="Seguro">
              {joined(profile.insuranceProvider, profile.insuranceNumber)}
            </Entry>
            <Entry label="Notas del paciente">{profile.notes}</Entry>
          </dl>
        </>
      )}
    </section>
  );
}

function OwnData({ patientId, own }: { patientId: string; own: Own }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="border-border bg-card space-y-4 rounded-lg border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Tus datos de este paciente</h2>
          <p className="text-muted-foreground mt-1 flex items-center gap-1.5 text-sm">
            <LockKeyhole aria-hidden className="size-3.5" />
            Solo tú los ves
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => setOpen(true)}
        >
          {own ? "Editar tus datos" : "Agregar tus datos"}
        </Button>
      </div>
      {own ? (
        <>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <Entry label="Tipo de sangre">
              {own.bloodType && bloodTypes[own.bloodType]}
            </Entry>
            {lists.map(({ key, label }) => (
              <Entry key={key} label={label}>
                {own[key].join(", ")}
              </Entry>
            ))}
            <Entry label="Notas">{own.notes}</Entry>
          </dl>
          <p className="text-muted-foreground text-xs">
            Actualizado el {formatDate(own.updatedAt)}
          </p>
        </>
      ) : (
        <p className="text-muted-foreground text-sm">
          Anota lo que detectes en consulta. No cambia el perfil del paciente.
        </p>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <OwnDataForm
            patientId={patientId}
            own={own}
            onClose={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Entry({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 wrap-break-word whitespace-pre-wrap">
        {children || "Sin registrar"}
      </dd>
    </div>
  );
}

function OwnDataForm({
  patientId,
  own,
  onClose,
}: {
  patientId: string;
  own: Own;
  onClose: () => void;
}) {
  // Keep the version that was opened: the server compares it when saving.
  const [version] = useState(own?.version ?? 0);
  const [bloodType, setBloodType] = useState<BloodType | "">(
    own?.bloodType ?? "",
  );
  const [values, setValues] = useState({
    allergies: own?.allergies.join("\n") ?? "",
    medications: own?.medications.join("\n") ?? "",
    chronicDiseases: own?.chronicDiseases.join("\n") ?? "",
    surgeries: own?.surgeries.join("\n") ?? "",
    immunizations: own?.immunizations.join("\n") ?? "",
    notes: own?.notes ?? "",
  });
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const save = api.patients.saveBasicHistory.useMutation();
  const utils = api.useUtils();
  const refresh = () =>
    utils.patients.getBasicHistory.invalidate({ patientId });

  async function submit() {
    setError("");
    try {
      const response = await save.mutateAsync({
        patientId,
        version,
        bloodType: bloodType || null,
        allergies: values.allergies.split("\n"),
        medications: values.medications.split("\n"),
        chronicDiseases: values.chronicDiseases.split("\n"),
        surgeries: values.surgeries.split("\n"),
        immunizations: values.immunizations.split("\n"),
        notes: values.notes,
      });
      setConflict(response.error === "CONFLICT");
      unwrapTrpcResult(response);
      toast.success("Tus datos se guardaron");
      await refresh();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar.");
    }
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!save.isPending) void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>Tus datos de este paciente</DialogTitle>
        <DialogDescription>
          Solo tú los ves. No cambian lo que reportó el paciente.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="own-bloodType">Tipo de sangre</Label>
          <Select
            value={bloodType || "NONE"}
            disabled={save.isPending}
            onValueChange={(value) =>
              setBloodType(value === "NONE" ? "" : (value as BloodType))
            }
          >
            <SelectTrigger id="own-bloodType" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NONE">Sin registrar</SelectItem>
              {Object.entries(bloodTypes).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {lists.map(({ key, label }) => (
          <div key={key} className="space-y-2">
            <Label htmlFor={`own-${key}`}>{label} (una por línea)</Label>
            <Textarea
              id={`own-${key}`}
              rows={3}
              value={values[key]}
              disabled={save.isPending}
              onChange={(event) =>
                setValues({ ...values, [key]: event.target.value })
              }
            />
          </div>
        ))}
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="own-notes">Notas</Label>
          <Textarea
            id="own-notes"
            rows={3}
            maxLength={4_000}
            value={values.notes}
            disabled={save.isPending}
            onChange={(event) =>
              setValues({ ...values, notes: event.target.value })
            }
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <DialogFooter>
        {conflict && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              void refresh();
              onClose();
            }}
          >
            Ver versión actual
          </Button>
        )}
        <Button
          type="submit"
          className="min-h-11"
          disabled={save.isPending || conflict}
        >
          {save.isPending ? "Guardando…" : "Guardar tus datos"}
        </Button>
      </DialogFooter>
    </form>
  );
}
