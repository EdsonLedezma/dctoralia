import { put } from "@vercel/blob";
import { randomUUID } from "node:crypto";

import { professionalImageMaxBytes } from "~/lib/clinical-documents";
import { createTRPCContext } from "~/server/api/trpc";
import { resolveClinicalActor } from "~/server/domain/clinical/access";
import {
  normalizeProfessionalImage,
  professionalImageStorage,
  removeProfessionalImage,
} from "~/server/domain/clinical/professional-images";
import {
  readBoundedRequestBody,
  RequestBodyTooLargeError,
} from "~/server/security/request-body";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ image: string }> };

async function updateImage(request: Request, { params }: RouteContext) {
  const { image } = await params;
  if (image !== "signature" && image !== "logo")
    return new Response(null, { status: 404 });
  const field = image === "signature" ? "signaturePathname" : "logoPathname";
  const ctx = await createTRPCContext({ headers: request.headers });
  const user = ctx.session?.user;
  if (!user?.id) return new Response(null, { status: 401 });
  const actor = await resolveClinicalActor({
    db: ctx.db,
    userId: user.id,
    role: user.role,
    workspace: await ctx.getWorkspace(),
  });
  if (!actor) return new Response(null, { status: 403 });

  const storage = professionalImageStorage();
  if (!storage)
    return Response.json(
      { error: "El almacenamiento privado de imágenes no está configurado." },
      { status: 503 },
    );

  try {
    const doctorId = actor.doctorId;
    let imageBytes: Buffer | null = null;
    if (request.method === "PUT") {
      const contentType = request.headers.get("content-type") ?? "";
      const bytes = await readBoundedRequestBody(
        request,
        professionalImageMaxBytes,
      );
      imageBytes = await normalizeProfessionalImage(bytes, contentType);
      if (!imageBytes) {
        return Response.json(
          {
            error:
              "Selecciona una imagen PNG o JPG válida de hasta 4 megapíxeles.",
          },
          { status: 400 },
        );
      }
    }
    await ctx.db.doctorProfessionalProfile.createMany({
      data: { doctorId },
      skipDuplicates: true,
    });
    const previous = await ctx.db.doctorProfessionalProfile.findUniqueOrThrow({
      where: { doctorId },
      select: { [field]: true },
    });
    let pathname: string | null = null;
    if (imageBytes) {
      const blob = await put(
        `professional-profiles/${doctorId}/${image}-${randomUUID()}.jpg`,
        imageBytes,
        { access: "private", contentType: "image/jpeg", ...storage },
      );
      pathname = blob.pathname;
    }
    const update = await ctx.db.doctorProfessionalProfile.updateMany({
      where: { doctorId, [field]: previous[field] },
      data: { [field]: pathname },
    });
    if (!update.count) {
      if (pathname) await removeProfessionalImage(pathname, storage);
      return Response.json(
        {
          error:
            "La imagen cambió en otra sesión. Recarga el perfil e inténtalo de nuevo.",
        },
        { status: 409 },
      );
    }
    if (previous[field])
      await removeProfessionalImage(previous[field], storage);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return Response.json(
        { error: "La imagen debe pesar como máximo 1 MB." },
        { status: 413 },
      );
    }
    return Response.json(
      { error: "No se pudo guardar el cambio de imagen." },
      { status: 502 },
    );
  }
}

export const PUT = updateImage;
export const DELETE = updateImage;
