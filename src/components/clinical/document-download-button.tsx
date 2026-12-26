"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import Link from "next/link";

import { Button } from "~/components/ui/button";

export function DocumentDownloadButton({
  id,
  kind,
  physician = false,
}: {
  id: string;
  kind: "prescriptions" | "orders";
  physician?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [incomplete, setIncomplete] = useState(false);

  const download = async () => {
    setPending(true);
    setError("");
    setIncomplete(false);
    try {
      const response = await fetch(
        `/api/clinical/${kind}/${encodeURIComponent(id)}/pdf`,
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setIncomplete(response.status === 422);
        throw new Error(body?.error ?? "No se pudo descargar el PDF.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download =
        response.headers
          .get("Content-Disposition")
          ?.match(/filename="([^"]+)"/)?.[1] ?? "documento.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No se pudo descargar el PDF.",
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={download}
      >
        <Download aria-hidden="true" />
        {pending ? "Preparando PDF…" : "Descargar PDF"}
      </Button>
      {error && (
        <div role="alert" className="text-sm">
          <p>{error}</p>
          {incomplete && physician && (
            <Link
              href="/dashboard/profile#professional-profile"
              className="underline underline-offset-4"
            >
              Revisar perfil profesional
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
