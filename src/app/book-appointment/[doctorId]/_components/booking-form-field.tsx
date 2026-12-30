"use client";

import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { Label } from "~/components/ui/label";

export function FieldError({
  id,
  children,
}: {
  id: string;
  children?: string;
}) {
  if (!children) return null;
  return (
    <p
      id={id}
      className="text-foreground flex items-start gap-1.5 text-sm font-medium"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

/** Persistent label, control and its error, in that order. */
export function BookingFormField({
  id,
  label,
  error,
  className,
  children,
}: {
  id: string;
  label: ReactNode;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`space-y-2 ${className ?? ""}`}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

/** Keeps the focused field between the keyboard and the fixed action bar. */
export function BookingFormArea({ children }: { children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  const revealFocusedField = useCallback(() => {
    if (window.innerWidth >= 768) return;
    const field = document.activeElement;
    if (
      !(field instanceof HTMLElement) ||
      !area.current?.contains(field) ||
      !field.matches("input,textarea,[role=checkbox]")
    )
      return;
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? window.innerHeight);
    const actions = document
      .querySelector("[data-booking-actions]")
      ?.getBoundingClientRect();
    const visibleBottom = Math.min(bottom, actions?.top ?? bottom) - 16;
    const bounds = field.getBoundingClientRect();
    if (bounds.bottom > visibleBottom || bounds.top < top + 72)
      field.scrollIntoView({ block: "center", behavior: "instant" });
  }, []);
  useEffect(() => {
    window.visualViewport?.addEventListener("resize", revealFocusedField);
    return () => {
      window.visualViewport?.removeEventListener("resize", revealFocusedField);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [revealFocusedField]);
  return (
    <div
      ref={area}
      className="space-y-6"
      onFocusCapture={() => {
        if (frame.current !== null) cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(revealFocusedField);
      }}
      onKeyDown={(event) => {
        // The keyboard's "next" key moves through the form, never submits it.
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
        if (!(event.target instanceof HTMLInputElement)) return;
        event.preventDefault();
        const fields = [
          ...(area.current?.querySelectorAll<HTMLElement>(
            "input:not([type=hidden],[aria-hidden=true],:disabled),textarea:not(:disabled)",
          ) ?? []),
        ].filter((field) => field.offsetParent !== null);
        fields[fields.indexOf(event.target) + 1]?.focus();
      }}
    >
      {children}
    </div>
  );
}
