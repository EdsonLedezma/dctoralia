"use client";
import { PasswordInput } from "~/components/auth/password-input";
import { Label } from "~/components/ui/label";

export const MIN_PASSWORD_LENGTH = 10;

export function newPasswordError(password: string, confirmation: string) {
  if (password.length < MIN_PASSWORD_LENGTH)
    return `Usa al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  return password === confirmation ? null : "Las contraseñas no coinciden.";
}

export function NewPasswordFields({
  password,
  confirmation,
  onPasswordChange,
  onConfirmationChange,
  disabled,
}: {
  password: string;
  confirmation: string;
  onPasswordChange: (value: string) => void;
  onConfirmationChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="new-password">Contraseña nueva</Label>
        <PasswordInput
          id="new-password"
          autoComplete="new-password"
          aria-describedby="new-password-help"
          value={password}
          onChange={(event) => onPasswordChange(event.target.value)}
          minLength={MIN_PASSWORD_LENGTH}
          maxLength={128}
          required
          disabled={disabled}
        />
        <p id="new-password-help" className="text-muted-foreground text-xs">
          Mínimo {MIN_PASSWORD_LENGTH} caracteres.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm-password">Repite la contraseña</Label>
        <PasswordInput
          id="confirm-password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => onConfirmationChange(event.target.value)}
          maxLength={128}
          required
          disabled={disabled}
        />
      </div>
    </>
  );
}
