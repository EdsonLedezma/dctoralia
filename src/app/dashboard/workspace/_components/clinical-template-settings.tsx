"use client";

import { useState, type ReactNode } from "react";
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
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import {
  soapFields,
  type SoapField,
  type SoapValues,
} from "~/server/domain/note-templates/templates";
import { api } from "~/trpc/react";

function Editor({
  label,
  title,
  description,
  render,
}: {
  label: string;
  title: string;
  description: string;
  render: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {render(() => setOpen(false))}
      </DialogContent>
    </Dialog>
  );
}

function ConsentTemplateEditor({
  initial,
}: {
  initial?: { id: string; title: string; body: string };
}) {
  return (
    <Editor
      label={initial ? "Editar" : "Nueva plantilla de consentimiento"}
      title={
        initial
          ? "Editar plantilla de consentimiento"
          : "Nueva plantilla de consentimiento"
      }
      description="Incluye los riesgos y beneficios esperados y la autorización para la atención de contingencias."
      render={(close) => (
        <ConsentTemplateForm initial={initial} close={close} />
      )}
    />
  );
}

function ConsentTemplateForm({
  initial,
  close,
}: {
  initial?: { id: string; title: string; body: string };
  close: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const utils = api.useUtils();
  const save = api.clinicalAdoption.saveConsentTemplate.useMutation({
    onSuccess: async () => {
      await utils.clinicalAdoption.consentTemplates.invalidate();
      close();
      toast.success("Plantilla guardada");
    },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ id: initial?.id, title, body });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="consent-template-title">Título</Label>
        <Input
          id="consent-template-title"
          required
          maxLength={160}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="consent-template-body">Contenido</Label>
        <Textarea
          id="consent-template-body"
          required
          rows={9}
          maxLength={16_000}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <p className="text-muted-foreground text-xs">
          Variables disponibles{" "}
          {"{{paciente}}, {{doctor}}, {{procedimiento}} y {{fecha}}"}.
        </p>
      </div>
      {save.error && (
        <p className="text-sm" role="alert">
          {save.error.message}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={save.isPending}>
          Guardar plantilla
        </Button>
      </DialogFooter>
    </form>
  );
}

type NoteTemplate = SoapValues & {
  id: string;
  name: string;
  specialty: string;
};
const soapEntries = Object.entries(soapFields) as [SoapField, string][];
function NoteTemplateForm({
  initial,
  close,
}: {
  initial?: NoteTemplate;
  close: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [specialty, setSpecialty] = useState(initial?.specialty ?? "");
  const [values, setValues] = useState<SoapValues>({
    subjective: initial?.subjective ?? "",
    objective: initial?.objective ?? "",
    assessment: initial?.assessment ?? "",
    plan: initial?.plan ?? "",
  });
  const utils = api.useUtils();
  const save = api.clinicalAdoption.saveNoteTemplate.useMutation({
    onSuccess: async () => {
      await utils.clinicalAdoption.noteTools.invalidate();
      close();
      toast.success("Plantilla guardada");
    },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ id: initial?.id, name, specialty, ...values });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="note-template-name">Nombre</Label>
          <Input
            id="note-template-name"
            required
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="note-template-specialty">Especialidad</Label>
          <Input
            id="note-template-specialty"
            required
            maxLength={120}
            value={specialty}
            onChange={(event) => setSpecialty(event.target.value)}
          />
        </div>
        {soapEntries.map(([key, label]) => (
          <div key={key} className="space-y-2">
            <Label htmlFor={`note-template-${key}`}>{label}</Label>
            <Textarea
              id={`note-template-${key}`}
              rows={3}
              maxLength={12_000}
              value={values[key]}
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
        <Button
          type="submit"
          disabled={
            save.isPending ||
            !Object.values(values).some((value) => value.trim())
          }
        >
          Guardar plantilla
        </Button>
      </DialogFooter>
    </form>
  );
}

type QuickPhrase = { id: string; label: string; text: string };
function QuickPhraseForm({
  initial,
  close,
}: {
  initial?: QuickPhrase;
  close: () => void;
}) {
  const [label, setLabel] = useState(initial?.label ?? "");
  const [text, setText] = useState(initial?.text ?? "");
  const utils = api.useUtils();
  const save = api.clinicalAdoption.saveQuickPhrase.useMutation({
    onSuccess: async () => {
      await utils.clinicalAdoption.noteTools.invalidate();
      close();
      toast.success("Frase guardada");
    },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ id: initial?.id, label, text });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="phrase-label">Nombre</Label>
        <Input
          id="phrase-label"
          required
          maxLength={100}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="phrase-text">Frase</Label>
        <Textarea
          id="phrase-text"
          required
          rows={5}
          maxLength={2000}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      {save.error && (
        <p className="text-sm" role="alert">
          {save.error.message}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={save.isPending}>
          Guardar frase
        </Button>
      </DialogFooter>
    </form>
  );
}

function TemplateRow({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <span>{name}</span>
      <div className="flex items-center gap-1">{children}</div>
    </li>
  );
}

export function ClinicalTemplateSettings() {
  const consents = api.clinicalAdoption.consentTemplates.useQuery();
  const tools = api.clinicalAdoption.noteTools.useQuery();
  const utils = api.useUtils();
  const removeNote = api.clinicalAdoption.deleteNoteTemplate.useMutation({
    onSuccess: () => utils.clinicalAdoption.noteTools.invalidate(),
    onError: (error) => toast.error(error.message),
  });
  const removePhrase = api.clinicalAdoption.deleteQuickPhrase.useMutation({
    onSuccess: () => utils.clinicalAdoption.noteTools.invalidate(),
    onError: (error) => toast.error(error.message),
  });
  return (
    <div className="border-border grid gap-4 border-b pb-5 sm:grid-cols-2">
      <section id="consent-template-settings" className="space-y-2">
        <h2 className="text-sm font-semibold">Plantillas de consentimiento</h2>
        {consents.isLoading && (
          <p className="text-muted-foreground text-sm">Cargando plantillas…</p>
        )}
        {consents.isError && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => void consents.refetch()}
          >
            Reintentar
          </Button>
        )}
        <ul className="divide-border divide-y">
          {consents.data?.map((item) => (
            <TemplateRow key={item.id} name={item.title}>
              <ConsentTemplateEditor initial={item} />
            </TemplateRow>
          ))}
        </ul>
        <ConsentTemplateEditor />
      </section>
      <section className="space-y-3">
        <div className="space-y-2">
          <h2 className="text-sm font-semibold">Plantillas SOAP</h2>
          {tools.isLoading && (
            <p className="text-muted-foreground text-sm">
              Cargando plantillas y frases…
            </p>
          )}
          {tools.isError && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => void tools.refetch()}
            >
              Reintentar
            </Button>
          )}
          <ul className="divide-border divide-y">
            {tools.data?.templates.map((item) => (
              <TemplateRow
                key={item.id}
                name={`${item.name} · ${item.specialty}`}
              >
                <Editor
                  label="Editar"
                  title="Editar plantilla SOAP"
                  description="El contenido se aplica a los campos vacíos de la nota."
                  render={(close) => (
                    <NoteTemplateForm initial={item} close={close} />
                  )}
                />
                <Editor
                  label="Eliminar"
                  title="Eliminar plantilla SOAP"
                  description={item.name}
                  render={(close) => (
                    <Button
                      type="button"
                      disabled={removeNote.isPending}
                      onClick={() =>
                        removeNote.mutate({ id: item.id }, { onSuccess: close })
                      }
                    >
                      Eliminar plantilla
                    </Button>
                  )}
                />
              </TemplateRow>
            ))}
          </ul>
          <Editor
            label="Nueva plantilla SOAP"
            title="Nueva plantilla SOAP"
            description="Escribe el contenido reutilizable de la nota."
            render={(close) => <NoteTemplateForm close={close} />}
          />
        </div>
        <div className="space-y-2">
          <h2 className="text-sm font-semibold">Frases rápidas</h2>
          <ul className="divide-border divide-y">
            {tools.data?.phrases.map((item) => (
              <TemplateRow key={item.id} name={item.label}>
                <Editor
                  label="Editar"
                  title="Editar frase rápida"
                  description="La frase se agrega al apartado que selecciones en la nota."
                  render={(close) => (
                    <QuickPhraseForm initial={item} close={close} />
                  )}
                />
                <Editor
                  label="Eliminar"
                  title="Eliminar frase rápida"
                  description={item.label}
                  render={(close) => (
                    <Button
                      type="button"
                      disabled={removePhrase.isPending}
                      onClick={() =>
                        removePhrase.mutate(
                          { id: item.id },
                          { onSuccess: close },
                        )
                      }
                    >
                      Eliminar frase
                    </Button>
                  )}
                />
              </TemplateRow>
            ))}
          </ul>
          <Editor
            label="Nueva frase rápida"
            title="Nueva frase rápida"
            description="Escribe una frase para insertar al redactar la nota."
            render={(close) => <QuickPhraseForm close={close} />}
          />
        </div>
      </section>
    </div>
  );
}
