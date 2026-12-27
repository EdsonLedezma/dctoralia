"use client";

import { useState } from "react";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Label } from "~/components/ui/label";
import { api, type RouterOutputs } from "~/trpc/react";

type Configuration = RouterOutputs["clinicLegal"]["configuration"];
const dateLabel = (value: Date) => value.toLocaleDateString("es-MX", { dateStyle: "long" });

export function ContractCard({ configuration }: { configuration: Configuration }) {
  const { contract, isOwner, clinicId } = configuration;
  const [agreed, setAgreed] = useState(false);
  const utils = api.useUtils();
  const accept = api.clinicLegal.acceptContract.useMutation({
    onSuccess: () => utils.clinicLegal.configuration.invalidate(),
    onError: (error) => {
      if (error.data?.code === "CONFLICT") void utils.clinicLegal.configuration.invalidate();
    },
  });

  return (
    <Card id="contrato-encargo">
      <CardHeader>
        <CardTitle>Contrato de encargo de tratamiento</CardTitle>
        <p className="text-muted-foreground text-sm">
          {contract.accepted
            ? `Versión ${contract.version} aceptada el ${dateLabel(contract.acceptedAt!)}.`
            : contract.graceUntil && contract.allowed
              ? `Hay una versión nueva (${contract.version}). Acéptala antes del ${dateLabel(contract.graceUntil)} para seguir usando las funciones clínicas nuevas.`
              : `Acepta la versión ${contract.version} para habilitar las funciones clínicas nuevas.`}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {!contract.accepted && (
          <>
            <div className="bg-muted max-h-72 overflow-y-auto rounded-xl p-4 text-sm leading-6 whitespace-pre-line">
              {contract.document}
            </div>
            {isOwner ? (
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <Checkbox id="contract-agree" checked={agreed} onCheckedChange={(value) => setAgreed(value === true)} />
                  <Label htmlFor="contract-agree" className="leading-5 font-normal">
                    Acepto este contrato en nombre de la clínica y tengo facultades para hacerlo.
                  </Label>
                </div>
                <Button
                  disabled={!agreed || accept.isPending}
                  onClick={() => accept.mutate({
                    clinicId, version: contract.version, document: contract.document, accepted: true,
                  })}
                >
                  {accept.isPending ? "Registrando…" : "Aceptar contrato"}
                </Button>
                {accept.error && <p role="alert" className="text-sm">{accept.error.message}</p>}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">Sólo el propietario de la clínica puede aceptarlo.</p>
            )}
          </>
        )}
        {contract.versions.length > 0 && (
          <ul className="divide-border divide-y text-sm">
            {contract.versions.map((item) => (
              <li key={item.version} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>Versión {item.version} · aceptada el {dateLabel(item.acceptedAt)}</span>
                <Button asChild size="sm" variant="ghost">
                  <a href={`/api/clinic-legal/contract/${encodeURIComponent(item.version)}`}>Descargar PDF</a>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
