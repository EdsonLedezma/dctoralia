"use client";

import type { ArcoRight } from "@prisma/client";
import { Label } from "~/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { arcoRightLabels } from "~/lib/legal/arco";

export const arcoRights = Object.keys(arcoRightLabels) as ArcoRight[];

/** Right and description fields shared by the public form and the patient portal. */
export function ArcoFields({
  id, right, details, onRight, onDetails, disabled,
}: {
  id: string;
  right: ArcoRight;
  details: string;
  onRight: (value: ArcoRight) => void;
  onDetails: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${id}-right`}>Derecho que deseas ejercer</Label>
        <Select value={right} onValueChange={(value) => onRight(value as ArcoRight)} disabled={disabled}>
          <SelectTrigger id={`${id}-right`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {arcoRights.map((value) => (
              <SelectItem key={value} value={value}>{arcoRightLabels[value]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-details`}>Describe tu solicitud</Label>
        <Textarea
          id={`${id}-details`}
          value={details}
          onChange={(event) => onDetails(event.target.value)}
          minLength={10}
          maxLength={4000}
          rows={5}
          disabled={disabled}
          placeholder="Indica qué datos y, en su caso, la corrección que solicitas."
        />
        {right === "CANCELLATION" && (
          <p className="text-muted-foreground text-xs leading-5">
            El expediente clínico debe conservarse al menos cinco años (NOM-004-SSA3-2012). La clínica te
            explicará qué datos puede cancelar y cuáles debe resguardar.
          </p>
        )}
      </div>
    </>
  );
}
