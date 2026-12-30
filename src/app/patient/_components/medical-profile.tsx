"use client";

import { useState } from "react";
import { RadioGroup } from "radix-ui";
import { toast } from "sonner";
import { MedicalProfileVisibilityNote } from "~/components/legal/medical-profile-sharing";
import { Card } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { api, type RouterInputs, type RouterOutputs } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";
import { ChipsField, withItem } from "./chips-field";
import { EditRow, EditSheet } from "./edit-sheet";

type History = RouterOutputs["patients"]["getMedicalHistory"]["result"];
type Input = RouterInputs["patients"]["upsertMedicalHistory"];
type BloodType = NonNullable<Input["bloodType"]>;

const bloodTypes: Record<BloodType, string> = {
  O_POS: "O+",
  O_NEG: "O−",
  A_POS: "A+",
  A_NEG: "A−",
  B_POS: "B+",
  B_NEG: "B−",
  AB_POS: "AB+",
  AB_NEG: "AB−",
};
const lists = [
  {
    key: "allergies",
    title: "Alergias",
    label: "Nueva alergia",
    placeholder: "Penicilina, mariscos…",
    empty: "Sin alergias registradas",
  },
  {
    key: "medications",
    title: "Medicamentos",
    label: "Nuevo medicamento",
    placeholder: "Nombre, dosis y cada cuándo",
    empty: "Sin medicamentos registrados",
  },
  {
    key: "chronicDiseases",
    title: "Padecimientos",
    label: "Nuevo padecimiento",
    placeholder: "Diabetes, hipertensión…",
    empty: "Sin padecimientos registrados",
  },
  {
    key: "surgeries",
    title: "Cirugías",
    label: "Nueva cirugía",
    placeholder: "Apendicectomía, 2019",
    empty: "Sin cirugías registradas",
  },
  {
    key: "immunizations",
    title: "Vacunas",
    label: "Nueva vacuna",
    placeholder: "Influenza, 2026",
    empty: "Sin vacunas registradas",
  },
] as const;
type ListKey = (typeof lists)[number]["key"];
type Editor = ListKey | "blood" | "body" | "emergency" | "insurance" | "notes";

/**
 * The server replaces every list on each save, so a short section always
 * travels with the current lists and the version they were read from.
 */
export function historyPatch(
  patientId: string,
  history: History | undefined,
  patch: Partial<Input>,
): Input {
  return {
    patientId,
    allergies: history?.allergies ?? [],
    medications: history?.medications ?? [],
    chronicDiseases: history?.chronicDiseases ?? [],
    surgeries: history?.surgeries ?? [],
    immunizations: history?.immunizations ?? [],
    lastUpdated: history?.lastUpdated ?? null,
    ...patch,
  };
}

function bodySummary(history: History | undefined) {
  const height = Number.parseFloat(history?.height ?? "");
  const weight = Number.parseFloat(history?.weight ?? "");
  const parts = [
    height > 0 && `${history?.height} cm`,
    weight > 0 && `${history?.weight} kg`,
    height > 0 &&
      weight > 0 &&
      `IMC ${(weight / (height / 100) ** 2).toFixed(1)}`,
  ].filter(Boolean);
  return parts.join(" · ");
}

export function MedicalProfile({
  patientId,
  history,
}: {
  patientId: string;
  history: History | undefined;
}) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const emergency = [
    history?.emergencyName,
    history?.emergencyRelation,
    history?.emergencyPhone,
  ]
    .filter(Boolean)
    .join(" · ");
  const insurance = [history?.insuranceProvider, history?.insuranceNumber]
    .filter(Boolean)
    .join(" · ");
  const body = bodySummary(history);
  return (
    <div className="space-y-4">
      <MedicalProfileVisibilityNote />
      <Card className="divide-border gap-0 divide-y rounded-3xl p-0">
        {lists.map(({ key, title, empty }) => {
          const items = history?.[key] ?? [];
          return (
            <EditRow
              key={key}
              label={title}
              empty={empty}
              onEdit={() => setEditor(key)}
            >
              {items.length > 0 && (
                <span className="flex flex-wrap gap-1.5 pt-1">
                  {items.map((item, index) => (
                    <span
                      key={`${item}-${index}`}
                      className="bg-muted rounded-2xl px-3 py-1 text-sm leading-5"
                    >
                      {item}
                    </span>
                  ))}
                </span>
              )}
            </EditRow>
          );
        })}
      </Card>
      <Card className="divide-border gap-0 divide-y rounded-3xl p-0">
        <EditRow
          label="Tipo de sangre"
          empty="No registrado"
          onEdit={() => setEditor("blood")}
        >
          {history?.bloodType && bloodTypes[history.bloodType]}
        </EditRow>
        <EditRow
          label="Altura y peso"
          empty="No registrados"
          onEdit={() => setEditor("body")}
        >
          {body}
        </EditRow>
        <EditRow
          label="Contacto de emergencia"
          empty="No registrado"
          onEdit={() => setEditor("emergency")}
        >
          {emergency}
        </EditRow>
        <EditRow
          label="Seguro médico"
          empty="No registrado"
          onEdit={() => setEditor("insurance")}
        >
          {insurance}
        </EditRow>
        <EditRow
          label="Notas para tus doctores"
          empty="Sin notas"
          onEdit={() => setEditor("notes")}
        >
          {history?.notes && (
            <span className="line-clamp-4 whitespace-pre-wrap">
              {history.notes}
            </span>
          )}
        </EditRow>
      </Card>
      {editor && (
        <HistoryEditor
          key={editor}
          editor={editor}
          patientId={patientId}
          history={history}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}

function HistoryEditor({
  editor,
  patientId,
  history,
  onClose,
}: {
  editor: Editor;
  patientId: string;
  history: History | undefined;
  onClose: () => void;
}) {
  const utils = api.useUtils();
  const save = api.patients.upsertMedicalHistory.useMutation();
  const list = lists.find(({ key }) => key === editor);
  const [patch, setPatch] = useState<Partial<Input>>({});
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const set = (next: Partial<Input>) =>
    setPatch((current) => ({ ...current, ...next }));
  const items = list ? (patch[list.key] ?? history?.[list.key] ?? []) : [];
  const text = (
    key:
      | "height"
      | "weight"
      | "emergencyName"
      | "emergencyPhone"
      | "emergencyRelation"
      | "insuranceProvider"
      | "insuranceNumber"
      | "notes",
  ) => ({
    id: `history-${key}`,
    value: patch[key] ?? history?.[key] ?? "",
    disabled: save.isPending,
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => set({ [key]: event.target.value }),
  });

  async function submit() {
    setError("");
    try {
      unwrapTrpcResult(
        await save.mutateAsync(
          historyPatch(patientId, history, {
            ...patch,
            ...(list && { [list.key]: withItem(items, pending) }),
          }),
        ),
      );
      await utils.patients.getMedicalHistory.invalidate();
      toast.success("Perfil médico guardado");
      onClose();
    } catch (cause) {
      // After a conflict the newest version loads and the draft stays.
      void utils.patients.getMedicalHistory.invalidate();
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo guardar. Reintenta.",
      );
    }
  }

  const copy: Record<Exclude<Editor, ListKey>, [string, string?]> = {
    blood: ["Tipo de sangre"],
    body: ["Altura y peso"],
    emergency: ["Contacto de emergencia", "A quién llamar si te pasa algo."],
    insurance: ["Seguro médico"],
    notes: ["Notas para tus doctores"],
  };
  const [title, description] = list
    ? [list.title, "Agrega una por una. Todos tus doctores las verán."]
    : copy[editor as Exclude<Editor, ListKey>];
  const bloodType =
    patch.bloodType !== undefined ? patch.bloodType : history?.bloodType;

  return (
    <EditSheet
      open
      title={title}
      description={description}
      dirty={Object.keys(patch).length > 0 || pending.trim() !== ""}
      saving={save.isPending}
      error={error}
      onSave={() => void submit()}
      onClose={onClose}
    >
      {list && (
        <ChipsField
          label={list.label}
          placeholder={list.placeholder}
          items={items}
          draft={pending}
          onItems={(next) => set({ [list.key]: next })}
          onDraft={setPending}
          disabled={save.isPending}
        />
      )}
      {editor === "blood" && (
        <RadioGroup.Root
          aria-label="Tipo de sangre"
          value={bloodType ?? "unknown"}
          onValueChange={(value) =>
            set({
              bloodType: value === "unknown" ? null : (value as BloodType),
            })
          }
          className="grid grid-cols-4 gap-2"
        >
          {[...Object.entries(bloodTypes), ["unknown", "No lo sé"]].map(
            ([value, label]) => (
              <RadioGroup.Item
                key={value}
                value={value!}
                disabled={save.isPending}
                className={`border-border bg-card focus-visible:ring-ring data-[state=checked]:border-foreground data-[state=checked]:bg-accent data-[state=checked]:ring-foreground h-12 cursor-pointer rounded-xl border text-base focus-visible:ring-2 focus-visible:outline-none active:scale-[0.97] data-[state=checked]:font-semibold data-[state=checked]:ring-1 ${value === "unknown" ? "col-span-4" : ""}`}
              >
                {label}
              </RadioGroup.Item>
            ),
          )}
        </RadioGroup.Root>
      )}
      {editor === "body" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="history-height">Altura (cm)</Label>
            <Input
              {...text("height")}
              inputMode="decimal"
              maxLength={16}
              placeholder="165"
              enterKeyHint="next"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="history-weight">Peso (kg)</Label>
            <Input
              {...text("weight")}
              inputMode="decimal"
              maxLength={16}
              placeholder="68"
              enterKeyHint="done"
            />
          </div>
        </div>
      )}
      {editor === "emergency" && (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="history-emergencyName">Nombre</Label>
            <Input
              {...text("emergencyName")}
              maxLength={120}
              autoComplete="off"
              autoCapitalize="words"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="history-emergencyPhone">Teléfono</Label>
            <Input
              {...text("emergencyPhone")}
              type="tel"
              maxLength={40}
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="history-emergencyRelation">Qué es de ti</Label>
            <Input
              {...text("emergencyRelation")}
              maxLength={80}
              placeholder="Mamá, pareja, amigo…"
              autoComplete="off"
            />
          </div>
        </div>
      )}
      {editor === "insurance" && (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="history-insuranceProvider">Aseguradora</Label>
            <Input {...text("insuranceProvider")} maxLength={120} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="history-insuranceNumber">Número de póliza</Label>
            <Input
              {...text("insuranceNumber")}
              maxLength={80}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </div>
        </div>
      )}
      {editor === "notes" && (
        <div className="space-y-2">
          <Label htmlFor="history-notes">Notas</Label>
          <Textarea
            {...text("notes")}
            className="min-h-32"
            placeholder="Algo que tus doctores deban saber"
          />
        </div>
      )}
    </EditSheet>
  );
}
