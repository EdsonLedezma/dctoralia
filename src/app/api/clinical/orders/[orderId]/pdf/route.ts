import { downloadClinicalDocument } from "~/server/domain/clinical/document-download";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  const { orderId } = await params;
  return downloadClinicalDocument(request, "order", orderId);
}
