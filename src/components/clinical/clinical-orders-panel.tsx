"use client";

import { useId, useState, type FormEvent } from "react";

import { DocumentDownloadButton } from "~/components/clinical/document-download-button";
import {
  DocumentSignatureControl,
  type DocumentSignatureSummary,
} from "~/components/clinical/document-signature-control";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { clinicalOrderLabels } from "~/lib/clinical-documents";
import { api } from "~/trpc/react";

type OrderType = keyof typeof clinicalOrderLabels;
type OrderListItem = {
  id: string;
  type: OrderType;
  studies: string[];
  destinationSpecialty: string | null;
  electronicSignature?: DocumentSignatureSummary;
};

export function ClinicalOrdersPanel({
  encounterId,
  orders,
  onIssued,
}: {
  encounterId: string;
  orders: OrderListItem[];
  onIssued: () => void;
}) {
  const id = useId();
  const [isCreating, setIsCreating] = useState(false);
  const [type, setType] = useState<OrderType>("LABORATORIO");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const create = api.clinical.createOrder.useMutation();

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const values = new FormData(event.currentTarget);
    const studies = String(values.get("studies") ?? "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (
      type !== "REFERENCIA" &&
      (!studies.length ||
        studies.length > 20 ||
        studies.some((study) => study.length > 250))
    ) {
      setError(
        "Captura de 1 a 20 estudios, de hasta 250 caracteres por renglón.",
      );
      return;
    }
    try {
      const response = await create.mutateAsync({
        encounterId,
        presumptiveDiagnosis: String(values.get("diagnosis") ?? "").trim(),
        instructions: String(values.get("instructions") ?? "").trim(),
        ...(type === "REFERENCIA"
          ? {
              type,
              destinationSpecialty: String(
                values.get("specialty") ?? "",
              ).trim(),
            }
          : { type, studies }),
      });
      if (response.error) {
        setError(response.message);
        return;
      }
      setNotice(type === "REFERENCIA" ? "Referencia emitida" : "Orden emitida");
      setIsCreating(false);
      onIssued();
    } catch {
      setError(
        "No se pudo emitir el documento. Revisa los campos e inténtalo de nuevo.",
      );
    }
  };

  return (
    <section
      className="border-border mt-4 space-y-3 border-t pt-4"
      aria-labelledby={`${id}-title`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${id}-title`} className="text-sm font-medium">
          Órdenes y referencias
        </h3>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={create.isPending}
          aria-expanded={isCreating}
          onClick={() => {
            setError("");
            setNotice("");
            setIsCreating(!isCreating);
          }}
        >
          {isCreating ? "Cerrar formulario" : "Crear orden o referencia"}
        </Button>
      </div>
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {isCreating && (
        <form
          onSubmit={save}
          className="border-border grid gap-3 rounded-xl border p-3"
        >
          <Label htmlFor={`${id}-type`}>Tipo de documento</Label>
          <Select
            value={type}
            onValueChange={(value) => setType(value as OrderType)}
            disabled={create.isPending}
          >
            <SelectTrigger id={`${id}-type`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(clinicalOrderLabels).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {type === "REFERENCIA" ? (
            <>
              <Label htmlFor={`${id}-specialty`}>Especialidad de destino</Label>
              <Input
                id={`${id}-specialty`}
                name="specialty"
                required
                maxLength={160}
              />
            </>
          ) : (
            <>
              <Label htmlFor={`${id}-studies`}>
                Estudios solicitados, uno por renglón
              </Label>
              <Textarea
                id={`${id}-studies`}
                name="studies"
                required
                maxLength={5020}
              />
            </>
          )}
          <Label htmlFor={`${id}-diagnosis`}>Diagnóstico presuntivo</Label>
          <Input
            id={`${id}-diagnosis`}
            name="diagnosis"
            required
            maxLength={500}
          />
          <Label htmlFor={`${id}-instructions`}>Indicaciones</Label>
          <Textarea
            id={`${id}-instructions`}
            name="instructions"
            maxLength={4000}
          />
          {error && (
            <p role="alert" className="text-sm">
              {error}
            </p>
          )}
          <Button
            type="submit"
            size="sm"
            className="justify-self-end"
            disabled={create.isPending}
          >
            {create.isPending ? "Emitiendo…" : "Emitir documento"}
          </Button>
        </form>
      )}
      {orders.map((order) => (
        <div
          key={order.id}
          className="border-border bg-muted space-y-2 rounded-xl border p-3"
        >
          <p className="text-sm font-medium">
            {clinicalOrderLabels[order.type]}
          </p>
          <p className="text-muted-foreground text-sm">
            {order.destinationSpecialty ?? order.studies.join(" · ")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <DocumentDownloadButton id={order.id} kind="orders" physician />
            <DocumentSignatureControl
              type="ORDEN"
              documentId={order.id}
              signature={order.electronicSignature}
              onSigned={onIssued}
            />
          </div>
        </div>
      ))}
    </section>
  );
}
