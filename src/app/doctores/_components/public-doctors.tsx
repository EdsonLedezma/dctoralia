"use client";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { authPageHref } from "~/components/auth/auth-navigation";
import { PublicHeader } from "~/components/marketing/public-header";
import { DoctorsDirectory } from "~/components/doctors/doctors-directory";
import { api } from "~/trpc/react";
export function PublicDoctors() {
  const query = api.doctor.getAll.useQuery();
  const { data: session } = useSession();
  const filters = useSearchParams().toString();
  const homeHref = !session?.user
    ? "/"
    : session.user.role === "PATIENT"
      ? "/patient/dashboard"
      : "/dashboard";
  return (
    <div className="bg-background text-foreground min-h-dvh">
      <PublicHeader
        homeHref={homeHref}
        portalHref={
          session?.user
            ? homeHref
            : authPageHref(
                "/login",
                `/patient/doctors${filters ? `?${filters}` : ""}`,
              )
        }
        portalLabel={session?.user ? "Mi espacio" : "Iniciar sesión"}
      />
      <div className="mx-auto hidden max-w-5xl px-5 pt-4 sm:block sm:px-8 lg:px-0">
        <Link
          href={homeHref}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center gap-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {session?.user ? "Volver a mi espacio" : "Volver al inicio"}
        </Link>
      </div>
      <DoctorsDirectory
        doctors={query.data?.result ?? []}
        loading={query.isLoading}
        error={query.isError || !!query.data?.error}
        onRetry={() => void query.refetch()}
      />
    </div>
  );
}
