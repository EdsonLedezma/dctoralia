import { NextResponse } from "next/server";

import { db } from "~/server/db";
import { buildProcessorContractPdf } from "~/server/domain/clinic-legal/contract-pdf";
import { legalRouteContext, pdfHeaders } from "~/server/domain/clinic-legal/route-context";
import { PdfDependencyError } from "~/server/domain/clinical/pdf-template";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ version: string }> }) {
  const context = await legalRouteContext();
  if (!context) return new NextResponse(null, { status: 401 });
  const { workspace } = context;
  if (!workspace || !["OWNER", "ADMIN"].includes(workspace.membershipRole)) {
    return new NextResponse(null, { status: 403 });
  }
  const { version } = await params;
  const acceptance = await db.clinicProcessorAcceptance.findUnique({
    where: { clinicId_version: { clinicId: workspace.clinicId, version: version.slice(0, 30) } },
    select: {
      version: true, document: true, acceptedAt: true, acceptedBy: true, ip: true,
      clinic: { select: { name: true } },
    },
  });
  if (!acceptance) return new NextResponse(null, { status: 404 });
  const user = await db.user.findUnique({ where: { id: acceptance.acceptedBy }, select: { name: true, email: true } });

  try {
    const body = await buildProcessorContractPdf({
      document: acceptance.document,
      version: acceptance.version,
      clinicName: acceptance.clinic.name,
      acceptedAt: acceptance.acceptedAt,
      acceptedBy: user ? `${user.name} <${user.email}>` : acceptance.acceptedBy,
      ip: acceptance.ip,
    });
    return new Response(new Uint8Array(body), {
      headers: pdfHeaders(`contrato-encargo-${acceptance.version}.pdf`, body.byteLength),
    });
  } catch (error) {
    const message = error instanceof PdfDependencyError ? error.message : "No se pudo generar el PDF.";
    return NextResponse.json({ error: message }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
