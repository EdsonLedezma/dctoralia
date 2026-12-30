"use client";
import { PasswordInput } from "~/components/auth/password-input";
import { Label } from "~/components/ui/label";

export const MIN_PASSWORD_LENGTH = 10;

export function newPasswordError(password: string) {
  return password.length < MIN_PASSWORD_LENGTH
    ? `Usa al menos ${MIN_PASSWORD_LENGTH} caracteres.`
    : null;
}

/** One field with "mostrar" instead of typing it twice on a phone. */
export function NewPasswordField({
  password,
  onPasswordChange,
  error,
  disabled,
}: {
  password: string;
  onPasswordChange: (value: string) => void;
  error?: string | null;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor="new-password">Crea una contraseña</Label>
      <PasswordInput
        id="new-password"
        name="new-password"
        autoComplete="new-password"
        aria-invalid={Boolean(error)}
        aria-describedby="new-password-help"
        value={password}
        onChange={(event) => onPasswordChange(event.target.value)}
        maxLength={128}
        required
        disabled={disabled}
      />
      <p
        id="new-password-help"
        className={`text-xs leading-5 ${error ? "font-medium" : "text-muted-foreground"}`}
      >
        {error ??
          `Mínimo ${MIN_PASSWORD_LENGTH} caracteres. Toca el ojo para revisarla.`}
      </p>
    </div>
  );
}
