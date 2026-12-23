"use client";

import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  signatureFileMaxBytes,
  type SignatureDocumentType,
} from "~/lib/document-signatures";
import { api } from "~/trpc/react";

export type DocumentSignatureSummary = {
  id: string;
  verification: "VERIFIED" | "CHAIN_UNVERIFIED";
};

export function DocumentSignatureControl({
  type,
  documentId,
  signature,
  voided,
  onSigned,
}: {
  type: SignatureDocumentType;
  documentId: string;
  signature?: DocumentSignatureSummary;
  voided?: boolean;
  onSigned: () => void;
}) {
  const id = useId();
  const keyInput = useRef<HTMLInputElement>(null);
  const certificateInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<DocumentSignatureSummary>();
  const prepare = api.documentSignatures.prepare.useMutation();
  const sign = api.documentSignatures.sign.useMutation();
  const current = signature ?? saved;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = keyInput.current?.files?.[0];
    const certificate = certificateInput.current?.files?.[0];
    const password = passwordInput.current?.value;
    if (!key || !certificate || !password || busy.current) return;
    if (passwordInput.current) passwordInput.current.value = "";
    if (
      key.size > signatureFileMaxBytes ||
      certificate.size > signatureFileMaxBytes
    ) {
      setError("Selecciona archivos .cer y .key de hasta 16 KB.");
      return;
    }

    busy.current = true;
    setPending(true);
    setError("");
    try {
      const reference = { type, documentId };
      const { canonical } = await prepare.mutateAsync(reference);
      const { signDocumentInBrowser } = await import(
        "~/lib/sign-document-browser"
      );
      const proof = await signDocumentInBrowser(
        canonical,
        await key.arrayBuffer(),
        password,
        await certificate.arrayBuffer(),
      );
      setSaved(await sign.mutateAsync({ ...reference, ...proof }));
      setOpen(false);
      onSigned();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo firmar el documento.",
      );
    } finally {
      prepare.reset();
      sign.reset();
      busy.current = false;
      setPending(false);
    }
  }

  if (current) {
    return (
      <div className="text-sm">
        <Link
          className="underline underline-offset-4"
          href={`/verificar/${current.id}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Firmado con e.firma
        </Link>
        {current.verification === "CHAIN_UNVERIFIED" && (
          <span className="text-muted-foreground"> · Cadena no verificada</span>
        )}
      </div>
    );
  }
  if (voided) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy.current) return;
        setError("");
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          Firmar con e.firma
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Firmar con e.firma</DialogTitle>
          <DialogDescription>
            Usa tu e.firma personal del SAT. La llave y la contraseña se usan
            solo en este navegador.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${id}-cer`}>Certificado (.cer)</Label>
            <Input
              id={`${id}-cer`}
              ref={certificateInput}
              type="file"
              accept=".cer"
              required
              disabled={pending}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-key`}>Llave privada (.key)</Label>
            <Input
              id={`${id}-key`}
              ref={keyInput}
              type="file"
              accept=".key"
              required
              disabled={pending}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-password`}>Contraseña de la llave</Label>
            <Input
              id={`${id}-password`}
              ref={passwordInput}
              type="password"
              autoComplete="off"
              required
              disabled={pending}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Firmando…" : "Firmar documento"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
