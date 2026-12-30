"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import { api, type RouterOutputs } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";
import { AuthFormLoading, AuthShell } from "~/components/auth/auth-shell";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Checkbox } from "~/components/ui/checkbox";
import {
  NewPasswordField,
  newPasswordError,
} from "~/components/auth/new-password-fields";
import { PasswordInput } from "~/components/auth/password-input";

const HOME = "/patient/dashboard";
type Invitation = NonNullable<
  RouterOutputs["patientPortal"]["inspect"]["result"]
>;

const errorMessage = (problem: unknown) =>
  problem instanceof Error ? problem.message : "No se pudo activar el acceso.";

export function ActivatePatientView() {
  const params = useSearchParams();
  const [token] = useState(() => params.get("token") ?? "");
  const { data: session, status: sessionStatus } = useSession();
  const {
    mutate: inspectToken,
    data: inspection,
    isPending: inspecting,
    error: inspectError,
  } = api.patientPortal.inspect.useMutation();
  const [otherAccount, setOtherAccount] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!token) return;
    inspectToken({ token });
    // With a null state the Next router adopts the clean URL; passing its own
    // state back makes it restore the address that carries the token.
    window.history.replaceState(null, "", "/activar");
  }, [token, inspectToken]);
  // A cut-off link is rejected as a bad request: retrying would not help.
  const inspectFailed =
    inspectError !== null && inspectError.data?.code !== "BAD_REQUEST";
  const info = inspection?.result;
  const isPatient = session?.user.role === "PATIENT";
  const invited = Boolean(info && !info.alreadyActive && !done);
  const description =
    invited && info
      ? `${info.doctorName} te invitó. La ficha está a nombre de ${info.name}.`
      : "Tus citas, recetas y doctores en un solo lugar.";
  return (
    <AuthShell title="Tu espacio de salud" description={description}>
      <div className="grid gap-4">
        {done ? (
          <>
            <p role="status" className="text-muted-foreground text-sm">
              Tu acceso quedó activo. Inicia sesión con tu correo para ver a tus
              doctores.
            </p>
            <Button asChild className="w-full">
              <Link href={`/login?callbackUrl=${encodeURIComponent(HOME)}`}>
                Iniciar sesión
              </Link>
            </Button>
          </>
        ) : inspecting || (info && sessionStatus === "loading") ? (
          <AuthFormLoading />
        ) : inspectFailed ? (
          <>
            <p role="alert" className="text-sm">
              No pudimos conectar. Inténtalo de nuevo.
            </p>
            <Button variant="outline" onClick={() => inspectToken({ token })}>
              Reintentar
            </Button>
          </>
        ) : !token || !info ? (
          <>
            <p role="alert" className="text-sm">
              {inspection?.message ??
                "Abre el enlace que te envió el consultorio. Si venció, pide otro."}
            </p>
            <Button asChild variant="outline">
              <Link href="/login">Ya tengo acceso</Link>
            </Button>
          </>
        ) : info.alreadyActive ? (
          <>
            <p className="text-sm">Ya tienes acceso. Usa tu cuenta habitual.</p>
            <Button asChild>
              <Link href={isPatient ? HOME : "/login"}>
                {isPatient ? "Ir a mi espacio" : "Iniciar sesión"}
              </Link>
            </Button>
          </>
        ) : (
          <>
            {isPatient && !otherAccount ? (
              <LinkAccount
                token={token}
                account={session.user.email ?? session.user.name ?? "tu cuenta"}
                onOther={() => setOtherAccount(true)}
              />
            ) : (
              <ActivationForm
                token={token}
                info={info}
                onDone={() => setDone(true)}
              />
            )}
          </>
        )}
      </div>
    </AuthShell>
  );
}

function LinkAccount({
  token,
  account,
  onOther,
}: {
  token: string;
  account: string;
  onOther: () => void;
}) {
  const link = api.patientPortal.linkToMyAccount.useMutation();
  const [error, setError] = useState("");
  async function confirm() {
    setError("");
    try {
      unwrapTrpcResult(await link.mutateAsync({ token, confirmed: true }));
      window.location.replace(HOME);
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }
  return (
    <div className="grid gap-4">
      <p className="text-sm leading-6">
        Tienes la sesión abierta como{" "}
        <strong className="break-all">{account}</strong>. Si esta ficha es tuya,
        agrégala a tu cuenta.
      </p>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <Button
        className="w-full"
        disabled={link.isPending}
        onClick={() => void confirm()}
      >
        {link.isPending ? "Vinculando…" : "Vincular a mi cuenta"}
      </Button>
      <Button
        variant="ghost"
        className="w-full"
        disabled={link.isPending}
        onClick={onOther}
      >
        Usar otra cuenta
      </Button>
    </div>
  );
}

function ActivationForm({
  token,
  info,
  onDone,
}: {
  token: string;
  info: Invitation;
  onDone: () => void;
}) {
  const claim = api.patientPortal.claim.useMutation();
  const [existingAccount, setExistingAccount] = useState(false);
  const [email, setEmail] = useState(info.contactEmail ?? "");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneProblem, setPhoneProblem] = useState(false);
  const [passwordProblem, setPasswordProblem] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accepted || busy) return;
    const shortPassword = existingAccount ? null : newPasswordError(password);
    const missingDigits =
      !existingAccount && phone.replace(/\D/g, "").length < 10;
    setPasswordProblem(shortPassword);
    setPhoneProblem(missingDigits);
    setError("");
    if (missingDigits || shortPassword) {
      document
        .getElementById(missingDigits ? "activation-phone" : "new-password")
        ?.focus();
      return;
    }
    setBusy(true);
    try {
      const { login } = unwrapTrpcResult(
        await claim.mutateAsync({
          token,
          email,
          password,
          ...(!existingAccount && { phone: phone.trim() }),
          existingAccount,
          acceptedTerms: true,
        }),
      );
      // The account is active from here on; a failed sign-in only needs /login.
      const result = await signIn("credentials", {
        email: login,
        password,
        redirect: false,
      }).catch(() => undefined);
      if (result && !result.error) window.location.replace(HOME);
      else onDone();
    } catch (problem) {
      setError(errorMessage(problem));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} aria-busy={busy} className="grid gap-3">
      <div className="space-y-1.5">
        <Label htmlFor="activation-email">Correo para entrar</Label>
        <Input
          id="activation-email"
          type="email"
          name="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
          placeholder="nombre@correo.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          maxLength={128}
          required
          disabled={busy}
        />
      </div>
      {existingAccount ? (
        <div className="space-y-2">
          <Label htmlFor="activation-password">Contraseña de tu cuenta</Label>
          <PasswordInput
            id="activation-password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            maxLength={128}
            required
            disabled={busy}
          />
        </div>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="activation-phone">Tu WhatsApp</Label>
            <Input
              id="activation-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              enterKeyHint="next"
              placeholder="10 dígitos"
              aria-invalid={phoneProblem}
              aria-describedby="activation-phone-help"
              value={phone}
              onChange={(event) => {
                setPhone(event.target.value);
                setPhoneProblem(false);
              }}
              maxLength={40}
              required
              disabled={busy}
            />
            <p
              id="activation-phone-help"
              className={`text-xs leading-5 ${phoneProblem ? "font-medium" : "text-muted-foreground"}`}
            >
              {phoneProblem
                ? "Escribe los 10 dígitos de tu WhatsApp."
                : "Lo usamos para recuperar tu contraseña."}
            </p>
          </div>
          <NewPasswordField
            password={password}
            onPasswordChange={(value) => {
              setPassword(value);
              setPasswordProblem(null);
            }}
            error={passwordProblem}
            disabled={busy}
          />
        </>
      )}
      <label className="flex min-h-11 items-center gap-3 text-sm leading-5">
        <Checkbox
          checked={accepted}
          onCheckedChange={(value) => setAccepted(value === true)}
          disabled={busy}
        />
        <span>
          Acepto los{" "}
          <Link
            className="underline"
            href="/terminos"
            target="_blank"
            rel="noreferrer"
          >
            términos
          </Link>{" "}
          y el{" "}
          <Link
            className="underline"
            href="/aviso-de-privacidad"
            target="_blank"
            rel="noreferrer"
          >
            aviso de privacidad
          </Link>
          .
        </span>
      </label>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <Button
        type="submit"
        size="lg"
        disabled={!accepted || busy}
        className="h-12 w-full text-base"
      >
        {busy
          ? "Un momento…"
          : existingAccount
            ? "Vincular a mi cuenta"
            : "Crear mi acceso"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="w-full"
        disabled={busy}
        onClick={() => {
          setExistingAccount((value) => !value);
          setPassword("");
          setPhoneProblem(false);
          setPasswordProblem(null);
          setError("");
        }}
      >
        {existingAccount ? "Es mi primera vez aquí" : "Ya tengo una cuenta"}
      </Button>
    </form>
  );
}
