import { notFound, redirect } from "next/navigation";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { LicenseReviewQueue } from "./review-queue";

export default async function LicenseVerificationPage() {
  const session = await auth();
  if (!session) redirect("/login");
  if (
    session.user.role !== "ADMIN" ||
    !(await db.user.findUnique({
      where: { id: session.user.id, role: "ADMIN" },
      select: { id: true },
    }))
  )
    notFound();

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          Verificación de cédulas
        </h1>
        <p className="text-muted-foreground text-sm">
          Confirma que el nombre y la cédula coincidan en el Registro Nacional
          de Profesionistas antes de aprobar un perfil.
        </p>
        <a
          href="https://www.cedulaprofesional.sep.gob.mx"
          target="_blank"
          rel="noreferrer"
          className="text-sm underline underline-offset-4"
        >
          Consultar el registro de la SEP
        </a>
      </header>
      <LicenseReviewQueue />
    </main>
  );
}
