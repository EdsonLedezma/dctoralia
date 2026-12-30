"use client";

import { Button } from "~/components/ui/button";
import { api, type RouterOutputs } from "~/trpc/react";

export type AgendaContact = NonNullable<
  RouterOutputs["guestBooking"]["contacts"]["result"]
>[number];

/** Someone in this agenda already uses the phone: staff decides whether it is them. */
export function PossibleDuplicate({
  message,
  phone,
  doctorId,
  disabled,
  onSelect,
  onContinue,
}: {
  message: string;
  phone: string;
  doctorId?: string;
  disabled: boolean;
  onSelect: (contact: AgendaContact) => void;
  onContinue: () => void;
}) {
  const matches = api.guestBooking.contacts.useQuery({
    search: phone.replace(/\D/g, "").slice(-10),
    doctorId,
  });
  return (
    <section
      role="alert"
      className="border-border bg-muted space-y-3 rounded-2xl border p-4 text-sm"
    >
      <p>{message}</p>
      {matches.isLoading && (
        <p className="text-muted-foreground">Buscando la ficha…</p>
      )}
      <ul className="divide-border divide-y">
        {matches.data?.result?.map((contact) => (
          <li
            key={contact.id}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <span className="min-w-0">
              <strong className="block truncate font-medium">
                {contact.user.name}
              </strong>
              <span className="text-muted-foreground block truncate">
                {[contact.phone, contact.user.email ?? contact.contactEmail]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={disabled}
              onClick={() => onSelect(contact)}
            >
              Es esta persona
            </Button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="ghost"
        className="min-h-11"
        disabled={disabled}
        onClick={onContinue}
      >
        Registrar de todos modos
      </Button>
    </section>
  );
}
