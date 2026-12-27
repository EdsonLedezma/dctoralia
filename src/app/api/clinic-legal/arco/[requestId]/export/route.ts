import { NextResponse } from "next/server";
import { z } from "zod";

import { db } from "~/server/db";
import { legalRouteContext, pdfHeaders } from "~/server/domain/clinic-legal/route-context";

export const runtime = "nodejs";

/** The clinic's managers and the patient who filed the request can download an attached export. */
export async function GET(_request: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const context = await legalRouteContext();
  if (!context) return new NextResponse(null, { status: 401 });
  const id = z.string().cuid().safeParse((await params).requestId);
  if (!id.success) return new NextResponse(null, { status: 404 });
  const { user, workspace } = context;
  const manager = workspace && ["OWNER", "ADMIN"].includes(workspace.membershipRole) ? workspace.clinicId : null;
  const request = await db.clinicArcoRequest.findFirst({
    where: {
      id: id.data,
      status: { in: ["APPROVED", "FULFILLED"] },
      OR: [
        ...(manager ? [{ clinicId: manager }] : []),
        { requestedBy: user.id },
      ],
    },
    select: { id: true, clinicId: true, exportPdf: true },
  });
  if (!request?.exportPdf) return new NextResponse(null, { status: 404 });
  await db.clinicalAuditEvent.create({
    data: {
      clinicId: request.clinicId, actorUserId: user.id, resourceType: "ARCO_REQUEST",
      resourceId: request.id, action: "ARCO_EXPORT_DOWNLOADED",
    },
  });
  const body = new Uint8Array(request.exportPdf);
  return new Response(body, { headers: pdfHeaders(`expediente-arco-${request.id}.pdf`, body.byteLength) });
}
