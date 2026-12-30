"use client";
import { useState } from "react";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { BookingFormField } from "./booking-form-field";

export type ConsultationDetails = {
  symptoms: string;
  allergies: string;
  medications: string;
  context: string;
};
export function ConsultationDetailsForm({
  value,
  onChange,
  disabled,
  symptomsError,
}: {
  value: ConsultationDetails;
  onChange: (value: ConsultationDetails) => void;
  disabled: boolean;
  symptomsError?: string;
}) {
  const [showMore, setShowMore] = useState(
    Boolean(value.allergies || value.medications || value.context),
  );
  return (
    <div className="space-y-4">
      <BookingFormField
        id="symptoms"
        label="Motivo de consulta"
        error={symptomsError}
      >
        <Textarea
          id="symptoms"
          value={value.symptoms}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...value, symptoms: event.target.value })
          }
          maxLength={2000}
          placeholder="¿Qué necesitas atender?"
          required
          autoCapitalize="sentences"
          aria-invalid={Boolean(symptomsError)}
          aria-describedby={symptomsError ? "symptoms-error" : undefined}
          className="min-h-24"
        />
      </BookingFormField>
      <div className="border-border bg-card rounded-2xl border">
        <button
          type="button"
          aria-expanded={showMore}
          aria-controls="booking-more"
          onClick={() => setShowMore((open) => !open)}
          className="focus-visible:ring-ring active:bg-accent flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl px-4 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <span>
            <span className="block text-sm font-medium">
              Alergias y medicamentos
            </span>
            <span className="text-muted-foreground block text-xs leading-5">
              Opcional. Ayuda al médico a prepararse.
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`text-muted-foreground size-4 shrink-0 transition-transform duration-200 ease-out ${showMore ? "rotate-180" : ""}`}
          />
        </button>
        <div id="booking-more" hidden={!showMore}>
          <div className="space-y-5 px-4 pt-2 pb-5">
            <BookingFormField id="allergies" label="Alergias conocidas">
              <Input
                id="allergies"
                value={value.allergies}
                disabled={disabled}
                onChange={(event) =>
                  onChange({ ...value, allergies: event.target.value })
                }
                maxLength={1000}
                enterKeyHint="next"
                autoComplete="off"
                placeholder="Medicamentos, alimentos u otras"
              />
            </BookingFormField>
            <BookingFormField id="medications" label="Medicamentos actuales">
              <Input
                id="medications"
                value={value.medications}
                disabled={disabled}
                onChange={(event) =>
                  onChange({ ...value, medications: event.target.value })
                }
                maxLength={1000}
                enterKeyHint="next"
                autoComplete="off"
                placeholder="Nombre y dosis, si la conoces"
              />
            </BookingFormField>
            <BookingFormField id="context" label="¿Algo más que debamos saber?">
              <Textarea
                id="context"
                value={value.context}
                disabled={disabled}
                onChange={(event) =>
                  onChange({ ...value, context: event.target.value })
                }
                maxLength={2000}
                placeholder="Padecimientos, estudios previos o dudas"
              />
            </BookingFormField>
          </div>
        </div>
      </div>
      <p className="text-muted-foreground flex items-start gap-2 text-xs leading-5">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        Estas respuestas se comparten con el médico de esta cita.
      </p>
    </div>
  );
}
