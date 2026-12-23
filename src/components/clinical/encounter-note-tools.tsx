"use client";

import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "~/components/ui/command";
import { Label } from "~/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { searchCie10 } from "~/lib/cie10/search";
import {
  appendQuickPhrase,
  applySoapTemplate,
  soapFields,
  type SoapField,
  type SoapValues,
} from "~/server/domain/note-templates/templates";
import { api } from "~/trpc/react";

export type EncounterDiagnosisSelection = {
  code: string;
  description: string;
  isPrimary: boolean;
};

export function DiagnosisPicker({
  values,
  onChange,
}: {
  values: EncounterDiagnosisSelection[];
  onChange: (values: EncounterDiagnosisSelection[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const matches = searchCie10(query).filter(
    (match) => !values.some(({ code }) => code === match.code),
  );
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Diagnósticos CIE-10</p>
      {values.length > 0 && (
        <ul className="divide-border divide-y">
          {values.map((diagnosis) => (
            <li
              key={diagnosis.code}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
            >
              <div>
                <span className="font-medium">{diagnosis.code}</span>{" "}
                {diagnosis.description}
                {diagnosis.isPrimary && (
                  <span className="text-muted-foreground"> · Principal</span>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {!diagnosis.isPrimary && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      onChange(
                        values.map((item) => ({
                          ...item,
                          isPrimary: item.code === diagnosis.code,
                        })),
                      )
                    }
                  >
                    Marcar principal
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={`Quitar ${diagnosis.code}`}
                  onClick={() => {
                    const remaining = values.filter(
                      ({ code }) => code !== diagnosis.code,
                    );
                    onChange(
                      diagnosis.isPrimary
                        ? remaining.map((item, index) => ({
                            ...item,
                            isPrimary: index === 0,
                          }))
                        : remaining,
                    );
                  }}
                >
                  Quitar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={values.length >= 20}
          >
            Agregar diagnóstico
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[min(26rem,calc(100vw-2rem))] p-0"
        >
          <Command shouldFilter={false} label="Diagnóstico CIE-10">
            <CommandInput
              aria-label="Buscar por código o descripción"
              placeholder="Código o descripción"
              value={query}
              onValueChange={setQuery}
            />
            <CommandList>
              <CommandEmpty>
                {query.trim()
                  ? "Sin resultados disponibles en el catálogo local."
                  : "Escribe un código o diagnóstico."}
              </CommandEmpty>
              {matches.map((match) => (
                <CommandItem
                  key={match.code}
                  value={match.code}
                  onSelect={() => {
                    onChange([
                      ...values,
                      { ...match, isPrimary: values.length === 0 },
                    ]);
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  <span className="font-medium">{match.code}</span>{" "}
                  {match.description}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function NoteTools({
  current,
  onApply,
}: {
  current: SoapValues;
  onApply: (value: SoapValues) => void;
}) {
  const tools = api.clinicalAdoption.noteTools.useQuery();
  const [field, setField] = useState<SoapField>("subjective");
  const [templateId, setTemplateId] = useState("");
  const [phraseId, setPhraseId] = useState("");
  const template = tools.data?.templates.find(({ id }) => id === templateId);
  const phrase = tools.data?.phrases.find(({ id }) => id === phraseId);
  const phraseText = phrase && appendQuickPhrase(current[field], phrase.text);

  if (tools.isError)
    return (
      <Button
        type="button"
        variant="ghost"
        onClick={() => void tools.refetch()}
      >
        Reintentar cargar plantillas y frases
      </Button>
    );
  if (!tools.data?.templates.length && !tools.data?.phrases.length) return null;

  return (
    <div className="border-border grid gap-3 rounded-lg border p-3">
      {tools.data.templates.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-44 space-y-1">
            <Label htmlFor="note-template">Plantilla SOAP</Label>
            <Select value={templateId} onValueChange={setTemplateId}>
              <SelectTrigger id="note-template">
                <SelectValue placeholder="Selecciona una plantilla" />
              </SelectTrigger>
              <SelectContent>
                {tools.data.templates.map(({ id, name, specialty }) => (
                  <SelectItem key={id} value={id}>
                    {name} · {specialty}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!template}
            onClick={() => {
              if (template) onApply(applySoapTemplate(current, template));
            }}
          >
            Rellenar campos vacíos
          </Button>
        </div>
      )}
      {tools.data.phrases.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-44 space-y-1">
            <Label htmlFor="note-phrase">Frase rápida</Label>
            <Select value={phraseId} onValueChange={setPhraseId}>
              <SelectTrigger id="note-phrase">
                <SelectValue placeholder="Selecciona una frase" />
              </SelectTrigger>
              <SelectContent>
                {tools.data.phrases.map(({ id, label }) => (
                  <SelectItem key={id} value={id}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="note-phrase-field">Agregar en</Label>
            <Select
              value={field}
              onValueChange={(value: SoapField) => setField(value)}
            >
              <SelectTrigger id="note-phrase-field">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(soapFields).map(([key, label]) => (
                  <SelectItem key={key} value={key}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!phraseText || phraseText.length > 12_000}
            onClick={() => {
              if (phraseText) onApply({ ...current, [field]: phraseText });
            }}
          >
            Insertar frase
          </Button>
        </div>
      )}
    </div>
  );
}
