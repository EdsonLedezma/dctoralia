"use client";

import Link from "next/link";
import { api } from "~/trpc/react";
import { cn } from "~/lib/utils";

/** Shows the responsible clinic's notice when it is published. Renders nothing otherwise. */
export function ClinicPrivacyLink({
  doctorId, clinicId, className,
}: {
  doctorId: string;
  clinicId?: string | null;
  className?: string;
}) {
  const notice = api.clinicLegal.bookingNotice.useQuery(
    { doctorId, clinicId },
    { enabled: Boolean(doctorId), staleTime: 300_000 },
  );
  if (!notice.data) return null;
  return (
    <p className={cn("text-muted-foreground text-xs leading-5", className)}>
      El consultorio trata tus datos conforme a su{" "}
      <Link href={notice.data} target="_blank" className="text-foreground underline underline-offset-4">
        aviso de privacidad
      </Link>
      .
    </p>
  );
}
