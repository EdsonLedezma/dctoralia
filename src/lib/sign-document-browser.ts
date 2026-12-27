import forge from "node-forge";

export async function signDocumentInBrowser(
  canonical: string,
  encryptedKey: ArrayBuffer,
  password: string,
  certificate: ArrayBuffer,
) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Abre Docallia en una conexión segura (HTTPS) para firmar.");
  }

  const encryptedBytes = new Uint8Array(encryptedKey);
  let privateKey: CryptoKey;
  try {
    const encrypted = forge.asn1.fromDer(
      forge.util.binary.raw.encode(encryptedBytes),
    );
    const algorithm = Array.isArray(encrypted.value)
      ? encrypted.value[0]
      : undefined;
    const oid = Array.isArray(algorithm?.value)
      ? algorithm.value[0]
      : undefined;
    // PBES2 takes password bytes. Forge applies the Unicode conversion itself
    // for the legacy PKCS#12 password-based encryption algorithms.
    const pbes2 =
      oid?.type === forge.asn1.Type.OID &&
      typeof oid.value === "string" &&
      forge.asn1.derToOid(oid.value) === forge.pki.oids.pkcs5PBES2;
    const clear = forge.pki.decryptPrivateKeyInfo(
      encrypted,
      pbes2 ? forge.util.encodeUtf8(password) : password,
    );
    if (!clear) throw new Error();
    const pkcs8 = Uint8Array.from(forge.asn1.toDer(clear).getBytes(), (byte) =>
      byte.charCodeAt(0),
    );
    try {
      privateKey = await crypto.subtle.importKey(
        "pkcs8",
        pkcs8,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["sign"],
      );
    } finally {
      pkcs8.fill(0);
    }
  } catch {
    throw new Error(
      "No se pudo abrir la llave .key. Revisa el formato y la contraseña.",
    );
  } finally {
    encryptedBytes.fill(0);
  }

  const utf8 = new TextEncoder().encode(canonical);
  const [digest, signature] = await Promise.all([
    crypto.subtle.digest("SHA-256", utf8),
    crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, utf8),
  ]);
  return {
    digest: Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join(""),
    signature: btoa(forge.util.binary.raw.encode(new Uint8Array(signature))),
    certificate: btoa(
      forge.util.binary.raw.encode(new Uint8Array(certificate)),
    ),
  };
}
