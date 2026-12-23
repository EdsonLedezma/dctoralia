"use client";

import { useId, useState, type FormEvent } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { api } from "~/trpc/react";

const medicationFields = [
  {
    name: "name",
    label: "Nombre del medicamento",
    minLength: 2,
    maxLength: 160,
  },
  { name: "dose", label: "Dosis y presentación", minLength: 1, maxLength: 160 },
  {
    name: "route",
    label: "Vía de administración",
    minLength: 1,
    maxLength: 100,
  },
  { name: "frequency", label: "Frecuencia", minLength: 1, maxLength: 160 },
  { name: "duration", label: "Duración", minLength: 1, maxLength: 160 },
] as const;

export function PrescriptionForm({
  encounterId,
  onCancel,
  onIssued,
}: {
  encounterId: string;
  onCancel: () => void;
  onIssued: () => void;
}) {
  const id = useId();
  const [rows, setRows] = useState([0]);
  const [nextRow, setNextRow] = useState(1);
  const [error, setError] = useState("");
  const issue = api.clinical.issuePrescription.useMutation();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const medications = rows.map((row) => ({
      name: value(`name-${row}`),
      dose: value(`dose-${row}`),
      route: value(`route-${row}`),
      frequency: value(`frequency-${row}`),
      duration: value(`duration-${row}`),
      notes: value(`notes-${row}`) || undefined,
    }));
    try {
      const response = await issue.mutateAsync({
        encounterId,
        medications,
        instructions: value("instructions") || undefined,
      });
      if (response.error) {
        setError(response.message);
        return;
      }
      onIssued();
    } catch {
      setError(
        "No se pudo emitir la receta. Revisa los campos e inténtalo de nuevo.",
      );
    }
  };

  return (
    <form
      className="border-border mt-4 space-y-4 border-t pt-4"
      onSubmit={submit}
    >
      {rows.map((row, index) => (
        <fieldset
          key={row}
          disabled={issue.isPending}
          className="border-border grid gap-3 rounded-xl border p-3 sm:grid-cols-2"
        >
          <legend className="px-1 text-sm font-medium">
            Medicamento {index + 1}
          </legend>
          {medicationFields.map(({ name, label, minLength, maxLength }) => (
            <div key={name} className="space-y-2">
              <Label htmlFor={`${id}-${name}-${row}`}>{label}</Label>
              <Input
                id={`${id}-${name}-${row}`}
                name={`${name}-${row}`}
                minLength={minLength}
                maxLength={maxLength}
                required
              />
            </div>
          ))}
          <div className="space-y-2">
            <Label htmlFor={`${id}-notes-${row}`}>
              Indicaciones del medicamento
            </Label>
            <Input
              id={`${id}-notes-${row}`}
              name={`notes-${row}`}
              maxLength={1000}
            />
          </div>
          {rows.length > 1 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="justify-self-start"
              onClick={() => setRows(rows.filter((entry) => entry !== row))}
            >
              Quitar medicamento {index + 1}
            </Button>
          )}
        </fieldset>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={rows.length >= 20 || issue.isPending}
        onClick={() => {
          setRows([...rows, nextRow]);
          setNextRow(nextRow + 1);
        }}
      >
        Agregar medicamento
      </Button>
      <div className="space-y-2">
        <Label htmlFor={`${id}-instructions`}>Indicaciones generales</Label>
        <Textarea
          id={`${id}-instructions`}
          name="instructions"
          maxLength={4000}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={issue.isPending}
          onClick={onCancel}
        >
          Cancelar
        </Button>
        <Button type="submit" size="sm" disabled={issue.isPending}>
          {issue.isPending ? "Emitiendo…" : "Emitir y compartir con paciente"}
        </Button>
      </div>
    </form>
  );
}
