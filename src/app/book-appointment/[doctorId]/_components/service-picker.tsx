"use client";
import { RadioGroup } from "radix-ui";
import { Check } from "lucide-react";
import { priceLabel } from "~/components/doctors/directory-model";
import { Skeleton } from "~/components/ui/skeleton";
import type { RouterOutputs } from "~/trpc/react";
type Service = NonNullable<
  RouterOutputs["services"]["publicGetByDoctor"]["result"]
>[number];

export function ServicePicker({
  services,
  value,
  onChange,
}: {
  services: Service[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <RadioGroup.Root
      aria-label="Tipo de consulta"
      value={value}
      onValueChange={onChange}
      className="space-y-3"
    >
      {services.map((service) => (
        <RadioGroup.Item
          key={service.id}
          value={service.id}
          className="group border-border bg-card text-foreground hover:border-foreground/30 focus-visible:ring-ring data-[state=checked]:border-foreground data-[state=checked]:ring-foreground flex w-full cursor-pointer items-start gap-3 rounded-[20px] border p-4 text-left transition-[background-color,border-color,transform] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.985] data-[state=checked]:ring-1"
        >
          <span className="border-input group-data-[state=checked]:border-foreground mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border">
            <RadioGroup.Indicator>
              <Check className="size-3.5" strokeWidth={2.5} />
            </RadioGroup.Indicator>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base leading-6 font-semibold break-words sm:text-sm">
              {service.name}
            </span>
            {service.description && (
              <span className="text-muted-foreground mt-1 line-clamp-3 text-sm leading-5 sm:text-xs">
                {service.description}
              </span>
            )}
            <span className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
              <span className="text-muted-foreground">
                {service.duration} min ·{" "}
                {service.modality === "VIDEO" ? "Por video" : "Presencial"}
              </span>
              <span className="font-semibold tabular-nums">
                {priceLabel(Number(service.price))}
              </span>
            </span>
          </span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

export function ServicePickerSkeleton() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Cargando servicios…</span>
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} className="h-[6.5rem] rounded-[20px]" />
      ))}
    </div>
  );
}
