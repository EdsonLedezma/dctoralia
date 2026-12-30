"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  NewPasswordFields,
  newPasswordError,
} from "~/components/auth/new-password-fields";
import { Button } from "~/components/ui/button";
import { api } from "~/trpc/react";

export function NewPasswordForm() {
  const params = useSearchParams();
  const [token] = useState(() => params.get("token") ?? "");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const reset = api.auth.resetPassword.useMutation();
  // Keep the one-time token out of the address bar and the browser history.
  useEffect(() => {
    if (token) window.history.replaceState(null, "", "/recuperar/nueva");
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reset.isPending) return;
    const problem = newPasswordError(password, confirmation);
    setError(problem ?? "");
    if (problem) return;
    try {
      const response = await reset.mutateAsync({ token, password });
      if (response.error) setError(response.message);
    } catch {
      setError("No pudimos conectar. Inténtalo de nuevo.");
    }
  }

  if (reset.data && !reset.data.error)
    return (
      <>
        <p role="status" className="text-sm">
          {reset.data.message}
        </p>
        <Button asChild className="w-full">
          <Link href="/login">Iniciar sesión</Link>
        </Button>
      </>
    );
  if (!token || reset.data?.error === "INVALID_RESET_LINK")
    return (
      <>
        <p role="alert" className="text-sm">
          El enlace venció, ya se usó o está incompleto.
        </p>
        <Button asChild className="w-full">
          <Link href="/recuperar">Pedir otro enlace</Link>
        </Button>
      </>
    );
  return (
    <form onSubmit={submit} className="grid gap-5">
      <NewPasswordFields
        password={password}
        confirmation={confirmation}
        onPasswordChange={setPassword}
        onConfirmationChange={setConfirmation}
        disabled={reset.isPending}
      />
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={reset.isPending}>
        {reset.isPending ? "Guardando…" : "Guardar contraseña"}
      </Button>
    </form>
  );
}
