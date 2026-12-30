"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "~/components/ui/sheet";
import { useCompactOverlay } from "~/hooks/use-compact-overlay";

/**
 * One short section at a time. The draft survives an error, and closing with
 * unsaved changes asks once inside the sheet.
 */
export function EditSheet({
  open,
  title,
  description,
  dirty,
  saving,
  error,
  onSave,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  dirty: boolean;
  saving: boolean;
  error?: string;
  onSave: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const compact = useCompactOverlay();
  const [asking, setAsking] = useState(false);
  const close = () => {
    setAsking(false);
    onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (saving || !dirty) return;
    setAsking(false);
    onSave();
  };
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next || saving) return;
        if (dirty && !asking) setAsking(true);
        else close();
      }}
    >
      <SheetContent
        side={compact ? "bottom" : "right"}
        className="gap-0 rounded-t-[28px] p-0 sm:rounded-none"
      >
        <form
          noValidate
          onSubmit={submit}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-5 px-5 pt-6 pb-5">
            <div className="space-y-1 pr-12">
              <SheetTitle className="text-lg">{title}</SheetTitle>
              <SheetDescription
                className={description ? "leading-6" : "sr-only"}
              >
                {description ?? "Cambia los datos y guarda."}
              </SheetDescription>
            </div>
            {children}
          </div>
          <div className="bg-popover/95 border-border sticky bottom-0 z-10 grid gap-2 border-t px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {error && (
              <p
                role="alert"
                className="flex items-start gap-2 text-sm font-medium"
              >
                <CircleAlert
                  className="mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                {error}
              </p>
            )}
            {asking && (
              <p role="alert" className="text-sm">
                Tienes cambios sin guardar.
              </p>
            )}
            <Button
              type="submit"
              size="lg"
              className="h-12 text-base"
              disabled={saving || !dirty}
            >
              {saving ? "Guardando…" : "Guardar"}
            </Button>
            {asking && (
              <Button type="button" size="lg" variant="ghost" onClick={close}>
                Descartar cambios
              </Button>
            )}
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** A tappable line that shows the saved value and opens its editor. */
export function EditRow({
  label,
  children,
  empty,
  onEdit,
}: {
  label: string;
  children?: ReactNode;
  /** Text for a value the person has not written yet. */
  empty: string;
  onEdit: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onEdit}
      className="active:bg-accent hover:bg-accent/50 focus-visible:ring-ring flex min-h-16 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset sm:px-5"
    >
      <span className="min-w-0 flex-1">
        <span className="text-muted-foreground block text-xs leading-5">
          {label}
        </span>
        {children ? (
          <span className="block text-sm leading-6 font-medium break-words">
            {children}
          </span>
        ) : (
          <span className="text-muted-foreground block text-sm leading-6">
            {empty}
          </span>
        )}
      </span>
      <span className="text-muted-foreground shrink-0 text-sm font-medium">
        {children ? "Editar" : "Agregar"}
      </span>
    </button>
  );
}
