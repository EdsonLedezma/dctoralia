"use client";

import Link from "next/link";
import { OperationsShell } from "~/components/operations/operations-shell";
import { Button } from "~/components/ui/button";
import { clinicPrivacyHref } from "~/lib/legal/clinic-privacy";
import { api } from "~/trpc/react";
import { ArcoInbox } from "./arco-inbox";
import { ContractCard } from "./contract-card";
import { NoticeEditor } from "./notice-editor";

export function PrivacySettings() {
  const configuration = api.clinicLegal.configuration.useQuery(undefined, { retry: false });

  return (
    <OperationsShell>
      <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-semibold tracking-tight">Privacidad y datos</h1>
            <p className="text-muted-foreground text-sm">
              Tu clínica es responsable de los datos de sus pacientes; Docallia actúa como encargado.
            </p>
          </div>
          {configuration.data?.notice && (
            <Button asChild variant="outline">
              <Link href={clinicPrivacyHref(configuration.data.slug)} target="_blank">Ver aviso publicado</Link>
            </Button>
          )}
        </header>
        {configuration.isPending ? (
          <p role="status">Cargando…</p>
        ) : configuration.isError ? (
          <p role="alert" className="text-sm">{configuration.error.message}</p>
        ) : (
          <>
            <ContractCard configuration={configuration.data} />
            <NoticeEditor key={configuration.data.notice?.version ?? 0} configuration={configuration.data} />
            <ArcoInbox clinicId={configuration.data.clinicId} />
          </>
        )}
      </main>
    </OperationsShell>
  );
}
