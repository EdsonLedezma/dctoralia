import { cookies } from "next/headers";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { resolveWorkspaceContext } from "~/server/domain/workspaces/workspace-context";

/** Session and selected workspace for legal download routes. */
export async function legalRouteContext() {
  const session = await auth();
  if (!session?.user?.id) return null;
  const workspace = await resolveWorkspaceContext(db, session.user.id, (await cookies()).get("dopilot-workspace")?.value);
  return { user: session.user, workspace };
}

export const pdfHeaders = (filename: string, bytes: number) => ({
  "Content-Type": "application/pdf",
  "Content-Disposition": `attachment; filename="${filename}"`,
  "Content-Length": String(bytes),
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
});
