import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { env } from "~/env";
import { signatureDocumentLabels } from "~/lib/document-signatures";
import { db } from "~/server/db";
import { verifyPublicDocument } from "~/server/domain/document-signatures/public-verification";

export const metadata: Metadata = {
  title: "Verificar firma electrónica | Docallia",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const statusLabels = {
  VERIFIED: "Firma válida · Cadena del SAT verificada",
  CHAIN_UNVERIFIED: "Firma válida · Cadena no verificada",
  CHAIN_INVALID: "Firma válida · No se pudo validar la cadena del SAT",
  INVALID: "Firma inválida",
} as const;

export default async function VerificationPage({
  params,
}: {
  params: Promise<{ signatureId: string }>;
}) {
  const { signatureId } = await params;
  if (!z.string().uuid().safeParse(signatureId).success) notFound();
  const result = await verifyPublicDocument(
    db,
    signatureId,
    env.SAT_CA_BUNDLE_PATH,
  );
  if (!result) notFound();

  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <section className="bg-card border-border space-y-5 rounded-2xl border p-6">
        <h1 className="text-2xl font-semibold tracking-tight">
          Verificar firma electrónica
        </h1>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-muted-foreground">Documento</dt>
            <dd>{signatureDocumentLabels[result.type]}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Médico</dt>
            <dd>{result.signerName}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Fecha de firma</dt>
            <dd>
              <time dateTime={result.signedAt.toISOString()}>
                {result.signedAt.toISOString().replace("T", " ").slice(0, 19)}{" "}
                UTC
              </time>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Estado</dt>
            <dd className="font-medium">{statusLabels[result.status]}</dd>
            {result.voided && <dd>Receta anulada</dd>}
          </div>
        </dl>
      </section>
    </main>
  );
}
