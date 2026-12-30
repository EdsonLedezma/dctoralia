import { Suspense } from "react";
import { AuthFormLoading, AuthShell } from "~/components/auth/auth-shell";
import { NewPasswordForm } from "../_components/new-password-form";

export const metadata = {
  title: "Nueva contraseña · Docallia",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default function NewPasswordPage() {
  return (
    <AuthShell
      title="Crea una contraseña nueva"
      description="Después podrás entrar con tu correo."
    >
      <Suspense fallback={<AuthFormLoading />}>
        <NewPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
