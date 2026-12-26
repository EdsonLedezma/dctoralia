import { constants, X509Certificate, verify } from "node:crypto";
import { readFile } from "node:fs/promises";
import forge from "node-forge";
import { personalRfcPattern } from "~/lib/document-signatures";
import { documentDigest } from "./canonical";

export const documentSignatureAlgorithm = "RSA-SHA256";

export class SignatureVerificationError extends Error {}

function subjectValue(cert: forge.pki.Certificate, oid: string) {
  const fields = cert.subject.attributes.filter((field) => field.type === oid);
  const field = fields.length === 1 ? fields[0] : undefined;
  if (typeof field?.value !== "string") return "";
  return (
    Number(field.valueTagClass) === forge.asn1.Type.UTF8
      ? forge.util.decodeUtf8(field.value)
      : field.value
  ).trim();
}

function parseCertificate(certificate: string) {
  try {
    const der = Buffer.from(certificate, "base64");
    const native = new X509Certificate(der);
    if (!native.raw.equals(der)) throw new Error();
    return {
      native,
      parsed: forge.pki.certificateFromAsn1(
        forge.asn1.fromDer(der.toString("latin1")),
      ),
    };
  } catch {
    throw new SignatureVerificationError(
      "El archivo .cer debe ser un certificado X.509 en formato DER.",
    );
  }
}

function readIdentity(cert: ReturnType<typeof parseCertificate>) {
  // Anexo 20 del SAT: x500UniqueIdentifier = RFC[/RFC representante],
  // serialNumber del subject = CURP. El serial del certificado es otro campo.
  const rfc = (subjectValue(cert.parsed, "2.5.4.45").split("/")[0] ?? "")
    .trim()
    .toUpperCase();
  const curpValue = subjectValue(cert.parsed, "2.5.4.5").toUpperCase();
  const curp = /^[A-Z0-9]{18}$/u.test(curpValue) ? curpValue : null;
  const signerName = subjectValue(cert.parsed, "2.5.4.3");
  if (
    !personalRfcPattern.test(rfc) ||
    !signerName ||
    signerName.length > 256 ||
    /\p{Cc}/u.test(signerName)
  ) {
    throw new SignatureVerificationError(
      "El certificado debe contener el nombre y RFC de una persona física.",
    );
  }
  const serialBytes = Buffer.from(cert.native.serialNumber, "hex").toString(
    "ascii",
  );
  const serialNumber =
    /^[0-9]{20}$/.test(serialBytes) &&
    Buffer.from(serialBytes, "ascii").toString("hex").toUpperCase() ===
      cert.native.serialNumber
      ? serialBytes
      : cert.native.serialNumber;
  return { rfc, curp, signerName, serialNumber };
}

function normalizeName(name: string) {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .replace(/\s+/gu, " ");
}

export function assertSignerMatches(
  identity: { rfc: string; signerName: string },
  doctor: { rfc: string; name: string | null },
) {
  if (identity.rfc !== doctor.rfc) {
    throw new SignatureVerificationError(
      "El RFC del certificado no coincide con el de tu perfil profesional.",
    );
  }
  if (
    !doctor.name ||
    normalizeName(identity.signerName) !== normalizeName(doctor.name)
  ) {
    throw new SignatureVerificationError(
      "El nombre del certificado no coincide con el nombre de tu cuenta.",
    );
  }
}

export function verifyDocumentSignature(input: {
  canonical: string;
  digest: string;
  certificate: string;
  signature: string;
  signedAt: Date;
}) {
  if (documentDigest(input.canonical) !== input.digest) {
    throw new SignatureVerificationError(
      "El contenido del documento cambió. Vuelve a iniciar la firma.",
    );
  }
  const cert = parseCertificate(input.certificate);
  const { native, parsed } = cert;
  const { signedAt } = input;
  if (
    signedAt < parsed.validity.notBefore ||
    signedAt > parsed.validity.notAfter
  ) {
    throw new SignatureVerificationError(
      "El certificado estaba fuera de vigencia en la fecha de firma.",
    );
  }
  const usage = parsed.getExtension({ name: "keyUsage" }) as
    | { id?: string; digitalSignature?: boolean; nonRepudiation?: boolean }
    | undefined;
  if (
    native.ca ||
    usage?.id !== "2.5.29.15" ||
    !usage.digitalSignature ||
    !usage.nonRepudiation
  ) {
    throw new SignatureVerificationError(
      "Usa un certificado de e.firma habilitado para firma digital.",
    );
  }
  if (
    native.publicKey.asymmetricKeyType !== "rsa" ||
    (native.publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048 ||
    !verify(
      documentSignatureAlgorithm,
      Buffer.from(input.canonical, "utf8"),
      { key: native.publicKey, padding: constants.RSA_PKCS1_PADDING },
      Buffer.from(input.signature, "base64"),
    )
  ) {
    throw new SignatureVerificationError(
      "La firma no corresponde al documento y al certificado. Revisa que los archivos formen un par.",
    );
  }
  return readIdentity(cert);
}

export async function verifySatChain(
  certificate: string,
  signedAt: Date,
  bundlePath?: string,
) {
  if (!bundlePath) return "CHAIN_UNVERIFIED" as const;
  let authorities: ReturnType<typeof parseCertificate>[];
  try {
    const bundle = await readFile(bundlePath, "utf8");
    const pem =
      bundle.match(
        /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/gu,
      ) ?? [];
    authorities = pem.map((entry) =>
      parseCertificate(new X509Certificate(entry).raw.toString("base64")),
    );
    if (
      !authorities.some(isRoot) ||
      authorities.some(({ native }) => !native.ca)
    )
      throw new Error();
  } catch {
    throw new SignatureVerificationError(
      "El paquete de autoridades del SAT no está disponible o es inválido.",
    );
  }

  const leaf = parseCertificate(certificate);
  function walk(current: typeof leaf, path: typeof authorities): boolean {
    if (isRoot(current)) {
      try {
        return forge.pki.verifyCertificateChain(
          forge.pki.createCaStore([current.parsed]),
          [...path.map(({ parsed }) => parsed), current.parsed],
          { validityCheckDate: signedAt },
        );
      } catch {
        return false;
      }
    }
    return authorities.some(
      (issuer) =>
        !path.includes(issuer) &&
        issuer !== current &&
        current.native.checkIssued(issuer.native) &&
        current.native.verify(issuer.native.publicKey) &&
        walk(issuer, [...path, current]),
    );
  }
  // A leaf provided by the caller can never become a trust anchor.
  if (!walk(leaf, [])) {
    throw new SignatureVerificationError(
      "El certificado no encadena a una raíz configurada del SAT en la fecha de firma.",
    );
  }
  return "VERIFIED" as const;
}

function isRoot({ native }: ReturnType<typeof parseCertificate>) {
  return (
    native.ca &&
    native.subject === native.issuer &&
    native.checkIssued(native) &&
    native.verify(native.publicKey)
  );
}
