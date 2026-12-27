import { downloadClinicalDocument } from "~/server/domain/clinical/document-download";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ prescriptionId: string }> },
) {
  const { prescriptionId } = await params;
  return downloadClinicalDocument(request, "prescription", prescriptionId);
}
