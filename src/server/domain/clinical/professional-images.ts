import { del, get } from "@vercel/blob";
import sharp from "sharp";

import { env } from "~/env";
import {
  professionalImageMaxBytes,
  professionalImageTypes,
} from "~/lib/clinical-documents";
import { hasAllowedFileSignature } from "~/server/security/file-signatures";

export function professionalImageStorage() {
  const token =
    env.NODE_ENV === "production" ? undefined : env.CLINICAL_READ_WRITE_TOKEN;
  if (!token && !(env.VERCEL_OIDC_TOKEN && env.CLINICAL_STORE_ID)) return null;
  return {
    token,
    oidcToken: env.VERCEL_OIDC_TOKEN,
    storeId: env.CLINICAL_STORE_ID,
  };
}

export async function normalizeProfessionalImage(
  bytes: Uint8Array<ArrayBuffer>,
  type: string,
) {
  if (!professionalImageTypes.some((allowed) => allowed === type)) return null;
  const matches = await hasAllowedFileSignature(
    new Blob([bytes]).stream(),
    type,
  );
  if (!matches) return null;

  try {
    // Decode before storing so PDFKit only handles bounded, valid images.
    return await sharp(bytes, {
      limitInputPixels: 4_000_000,
      failOn: "warning",
    })
      .autoOrient()
      .resize({
        width: 1_200,
        height: 1_200,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#fff" })
      .jpeg({ quality: 88 })
      .toBuffer();
  } catch {
    return null;
  }
}

export async function readProfessionalImage(pathname?: string | null) {
  if (!pathname) return undefined;
  const storage = professionalImageStorage();
  if (!storage)
    throw new Error("El almacenamiento privado no está configurado.");
  const blob = await get(pathname, { access: "private", ...storage });
  if (!blob || blob.statusCode !== 200)
    throw new Error("Imagen privada no disponible.");
  if (blob.blob.size > professionalImageMaxBytes) {
    await blob.stream.cancel();
    throw new Error("Imagen privada demasiado grande.");
  }
  return Buffer.from(await new Response(blob.stream).arrayBuffer());
}

export async function removeProfessionalImage(
  pathname: string,
  storage: NonNullable<ReturnType<typeof professionalImageStorage>>,
) {
  try {
    await del(pathname, storage);
  } catch {
    console.error("Could not delete an unused professional profile image");
  }
}
