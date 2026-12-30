"use client";

import { useId, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

/** Adds one item; repeated or blank text changes nothing. */
export function withItem(items: readonly string[], text: string) {
  const value = text.trim().replace(/\s+/g, " ");
  const known = items.some(
    (item) => item.toLocaleLowerCase("es") === value.toLocaleLowerCase("es"),
  );
  return !value || known ? [...items] : [...items, value];
}

export function ChipsField({
  label,
  placeholder,
  items,
  draft,
  onItems,
  onDraft,
  disabled,
}: {
  label: string;
  placeholder: string;
  items: readonly string[];
  /** Text still in the box; saving includes it too. */
  draft: string;
  onItems: (items: string[]) => void;
  onDraft: (text: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const add = () => {
    onItems(withItem(items, draft));
    onDraft("");
    input.current?.focus();
  };
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={id}>{label}</Label>
        <div className="flex gap-2">
          <Input
            ref={input}
            id={id}
            value={draft}
            disabled={disabled}
            maxLength={200}
            placeholder={placeholder}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="done"
            onChange={(event) => onDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing)
                return;
              // Enter adds the item; the form is saved with its own button.
              event.preventDefault();
              if (draft.trim()) add();
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={Boolean(disabled) || !draft.trim()}
            onClick={add}
          >
            Agregar
          </Button>
        </div>
      </div>
      {items.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Lista actual">
          {items.map((item, index) => (
            <li
              key={`${item}-${index}`}
              className="border-border bg-card flex max-w-full items-center rounded-3xl border pl-4 text-sm"
            >
              <span className="min-w-0 py-2 leading-5 break-words">{item}</span>
              <button
                type="button"
                disabled={disabled}
                aria-label={`Quitar ${item}`}
                onClick={() => onItems(items.filter((_, i) => i !== index))}
                className="text-muted-foreground active:text-foreground focus-visible:ring-ring flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
