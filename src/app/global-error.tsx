"use client";

import { useEffect } from "react";
import { captureBrowserException } from "~/server/observability/browser";
import "~/styles/globals.css";

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    if (!error.digest) captureBrowserException(error, "next.render");
  }, [error]);

  return (
    <html lang="es-MX">
      <body>
        <main className="mx-auto max-w-lg space-y-4 px-4 py-12">
          <h1 className="text-2xl font-semibold">
            No pudimos cargar la página
          </h1>
          <button
            type="button"
            className="glass-bubble min-h-11 rounded-full px-4"
            onClick={retry}
          >
            Reintentar
          </button>
        </main>
      </body>
    </html>
  );
}
