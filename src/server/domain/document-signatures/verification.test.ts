import { generateKeyPairSync, sign, X509Certificate } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import forge from "node-forge";
import type { PrismaClient } from "@prisma/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { signDocumentInBrowser } from "~/lib/sign-document-browser";
import {
  canonicalJson,
  documentDigest,
  loadSignableDocument,
} from "./canonical";
import { verifyPublicDocument } from "./public-verification";
import {
  assertSignerMatches,
  verifyDocumentSignature,
  verifySatChain,
} from "./verification";

const signedAt = new Date("2026-12-24T05:00:00.000Z");
const signer = "Elena López";
const rfc = "LOPE900101AA1";
const curp = "LOPE900101MDFXXX01";
const canonical = canonicalJson({
  version: 1,
  type: "RECETA",
  id: "p1",
  patientId: "patient",
  medications: [{ name: "Prueba", notes: null }],
});

function makeKeys() {
  return generateKeyPairSync("rsa", { modulusLength: 2048 });
}

function makeCert(
  keys: ReturnType<typeof makeKeys>,
  options: {
    authority?: boolean;
    issuer?: forge.pki.Certificate;
    issuerKey?: forge.pki.rsa.PrivateKey;
    expired?: boolean;
    digitalSignature?: boolean;
  } = {},
) {
  const cert = forge.pki.createCertificate();
  cert.publicKey = forge.pki.publicKeyFromPem(
    keys.publicKey.export({ type: "spki", format: "pem" }).toString(),
  );
  cert.serialNumber = options.authority
    ? "01"
    : Buffer.from("00001000000700012345").toString("hex");
  cert.validity.notBefore = new Date("2025-01-01T00:00:00.000Z");
  cert.validity.notAfter = new Date(
    options.expired ? "2026-01-01T00:00:00.000Z" : "2027-01-01T00:00:00.000Z",
  );
  cert.setSubject(
    options.authority
      ? [{ name: "commonName", value: "Autoridad de prueba" }]
      : [
          {
            name: "commonName",
            value: signer,
            valueTagClass: Number(forge.asn1.Type.UTF8),
          },
          { type: "2.5.4.45", value: `${rfc} / ` },
          { type: "2.5.4.5", value: curp },
        ],
  );
  cert.setIssuer(options.issuer?.subject.attributes ?? cert.subject.attributes);
  cert.setExtensions([
    {
      name: "basicConstraints",
      critical: true,
      cA: Boolean(options.authority),
    },
    {
      name: "keyUsage",
      critical: true,
      keyCertSign: Boolean(options.authority),
      digitalSignature:
        !options.authority && options.digitalSignature !== false,
      nonRepudiation: !options.authority,
    },
  ]);
  const key = forge.pki.privateKeyFromPem(
    keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  );
  cert.sign(options.issuerKey ?? key, forge.md.sha256.create());
  return {
    cert,
    key,
    der: new X509Certificate(forge.pki.certificateToPem(cert)).raw,
  };
}

let keys: ReturnType<typeof makeKeys>;
let root: ReturnType<typeof makeCert>;
let leaf: ReturnType<typeof makeCert>;
const proof = (der: Buffer) => ({
  canonical,
  signedAt,
  digest: documentDigest(canonical),
  certificate: der.toString("base64"),
  signature: sign(
    "RSA-SHA256",
    Buffer.from(canonical),
    keys.privateKey,
  ).toString("base64"),
});

beforeAll(() => {
  keys = makeKeys();
  root = makeCert(makeKeys(), { authority: true });
  leaf = makeCert(keys, { issuer: root.cert, issuerKey: root.key });
});

describe("firma de documentos clínicos con e.firma", () => {
  it("ordena recursivamente las claves y conserva el orden de los arreglos", () => {
    expect(canonicalJson({ z: [2, 1], a: { y: null, x: "México" } })).toBe(
      '{"a":{"x":"México","y":null},"z":[2,1]}',
    );
    expect(documentDigest(canonicalJson({ a: "á", b: 1 }))).toBe(
      documentDigest(canonicalJson({ b: 1, a: "á" })),
    );
  });

  it("verifica la firma y extrae RFC, CURP, nombre UTF-8 y número de serie del SAT", () => {
    const identity = verifyDocumentSignature(proof(leaf.der));
    expect(identity).toEqual({
      rfc,
      curp,
      signerName: signer,
      serialNumber: "00001000000700012345",
    });
    expect(() =>
      assertSignerMatches(identity, { rfc, name: "ELENA LOPEZ" }),
    ).not.toThrow();
    expect(() =>
      assertSignerMatches(identity, { rfc: "LOPE900101ZZ9", name: signer }),
    ).toThrow("RFC");
    expect(() =>
      assertSignerMatches(identity, { rfc, name: "Otra persona" }),
    ).toThrow("nombre");
  });

  it("rechaza el digest alterado y una firma reutilizada con otro documento", () => {
    const input = proof(leaf.der);
    expect(() =>
      verifyDocumentSignature({ ...input, digest: "0".repeat(64) }),
    ).toThrow("contenido");
    const otherDocument = canonical.replace("p1", "p2");
    expect(() =>
      verifyDocumentSignature({
        ...input,
        canonical: otherDocument,
        digest: documentDigest(otherDocument),
      }),
    ).toThrow("firma no corresponde");
  });

  it("rechaza certificados vencidos o sin uso de firma digital", () => {
    expect(() =>
      verifyDocumentSignature(proof(makeCert(keys, { expired: true }).der)),
    ).toThrow("fuera de vigencia");
    expect(() =>
      verifyDocumentSignature(
        proof(makeCert(keys, { digitalSignature: false }).der),
      ),
    ).toThrow("habilitado");
  });

  it.each(["aes-256-cbc", "des-ede3-cbc"])(
    "descifra PKCS#8 con %s y firma con Web Crypto sin enviar la llave",
    async (cipher) => {
      const password = "contraseña de prueba";
      const encryptedKey = keys.privateKey.export({
        type: "pkcs8",
        format: "der",
        cipher,
        passphrase: password,
      });
      const publicDer = Uint8Array.from(leaf.der).buffer;
      await expect(
        signDocumentInBrowser(
          canonical,
          Uint8Array.from(encryptedKey).buffer,
          "incorrecta",
          publicDer,
        ),
      ).rejects.toThrow("contraseña");
      const payload = await signDocumentInBrowser(
        canonical,
        Uint8Array.from(encryptedKey).buffer,
        password,
        publicDer,
      );
      expect(payload).toEqual(
        expect.objectContaining({ digest: documentDigest(canonical) }),
      );
      expect(Object.keys(payload).sort()).toEqual([
        "certificate",
        "digest",
        "signature",
      ]);
      expect(
        verifyDocumentSignature({ ...payload, canonical, signedAt }).rfc,
      ).toBe(rfc);
    },
  );

  it("abre una llave PKCS#8 con el esquema 3DES de PKCS#12 y contraseña Unicode", async () => {
    const password = "contraseña de prueba";
    const info = forge.pki.wrapRsaPrivateKey(
      forge.pki.privateKeyToAsn1(leaf.key),
    );
    const encrypted = forge.pki.encryptPrivateKeyInfo(info, password, {
      algorithm: "3des",
    });
    const der = Uint8Array.from(
      forge.asn1.toDer(encrypted).getBytes(),
      (byte) => byte.charCodeAt(0),
    );
    const payload = await signDocumentInBrowser(
      canonical,
      der.buffer,
      password,
      Uint8Array.from(leaf.der).buffer,
    );
    expect(
      verifyDocumentSignature({ ...payload, canonical, signedAt }).rfc,
    ).toBe(rfc);
  });

  it("valida una receta anulada y sólo devuelve los campos públicos", async () => {
    const prescription = {
      id: "rx",
      clinicId: "clinic",
      patientId: "private-patient",
      doctorId: "doctor",
      encounterId: "encounter",
      issuedByUserId: "user",
      issuedAt: signedAt,
      instructions: "Información privada",
      medications: [],
      voidedAt: null as Date | null,
    };
    const storedSignature = vi.fn();
    const db = {
      clinicalPrescription: { findFirst: vi.fn(async () => prescription) },
      documentSignature: { findUnique: storedSignature },
    } as unknown as PrismaClient;
    const reference = {
      clinicId: prescription.clinicId,
      documentId: prescription.id,
      type: "RECETA" as const,
    };
    const document = await loadSignableDocument(db, reference);
    expect(document).not.toBeNull();
    const content = document!.canonical;
    storedSignature.mockResolvedValue({
      ...reference,
      algorithm: "RSA-SHA256",
      digest: documentDigest(content),
      signature: sign(
        "RSA-SHA256",
        Buffer.from(content),
        keys.privateKey,
      ).toString("base64"),
      certificate: leaf.der.toString("base64"),
      signerName: signer,
      signedAt,
      rfc,
      serialNumber: "00001000000700012345",
    });
    prescription.voidedAt = new Date();
    await expect(verifyPublicDocument(db, "signature-id")).resolves.toEqual({
      type: "RECETA",
      signerName: signer,
      signedAt,
      voided: true,
      status: "CHAIN_UNVERIFIED",
    });
    prescription.instructions = "Contenido modificado";
    await expect(
      verifyPublicDocument(db, "signature-id"),
    ).resolves.toMatchObject({ status: "INVALID" });
  });

  it("valida la cadena configurada y rechaza certificados fuera de ella", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dopilot-fixtures-"));
    try {
      const bundle = join(dir, "ca.pem");
      await writeFile(bundle, forge.pki.certificateToPem(root.cert));
      await expect(
        verifySatChain(leaf.der.toString("base64"), signedAt),
      ).resolves.toBe("CHAIN_UNVERIFIED");
      await expect(
        verifySatChain(leaf.der.toString("base64"), signedAt, bundle),
      ).resolves.toBe("VERIFIED");
      await expect(
        verifySatChain(makeCert(keys).der.toString("base64"), signedAt, bundle),
      ).rejects.toThrow("no encadena");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
