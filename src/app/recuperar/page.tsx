import { AuthShell } from "~/components/auth/auth-shell";
import { RequestResetForm } from "./_components/request-reset-form";

export const metadata = {
  title: "Recuperar contraseña · Docallia",
  robots: { index: false, follow: false },
};
export default function RecoverPasswordPage() {
  return (
    <AuthShell
      title="Recupera tu contraseña"
      description="Escribe el correo de tu cuenta. Te enviaremos un enlace por WhatsApp."
    >
      <RequestResetForm />
    </AuthShell>
  );
}
