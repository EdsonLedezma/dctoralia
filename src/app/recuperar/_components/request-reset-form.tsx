"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { api } from "~/trpc/react";

export function RequestResetForm() {
  const [email, setEmail] = useState("");
  const request = api.auth.requestPasswordReset.useMutation();
  const sent = request.data && !request.data.error;
  const problem = request.isError
    ? "No pudimos conectar. Inténtalo de nuevo."
    : request.data?.error
      ? request.data.message
      : null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!request.isPending) request.mutate({ email });
  }
  return (
    <>
      {sent ? (
        <div role="status" className="space-y-3 text-sm leading-6">
          <p>{request.data.message}</p>
          <p className="text-muted-foreground">
            Puede tardar unos minutos. Si no llega, pide ayuda a tu consultorio.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="grid gap-5">
          <div className="space-y-2">
            <Label htmlFor="recovery-email">Correo</Label>
            <Input
              id="recovery-email"
              type="email"
              name="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="send"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              maxLength={128}
              required
              disabled={request.isPending}
            />
          </div>
          {problem && (
            <p role="alert" className="text-sm">
              {problem}
            </p>
          )}
          <Button
            type="submit"
            size="lg"
            className="h-12 w-full text-base"
            disabled={request.isPending}
          >
            {request.isPending ? "Enviando…" : "Enviar enlace"}
          </Button>
        </form>
      )}
      <Button asChild variant="ghost" className="w-full">
        <Link href="/login">Volver a iniciar sesión</Link>
      </Button>
    </>
  );
}
