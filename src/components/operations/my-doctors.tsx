"use client";
import Link from "next/link";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { avatarUrl } from "~/lib/avatar-url";
import { type RouterOutputs } from "~/trpc/react";

type MyDoctor = NonNullable<
  RouterOutputs["patientDoctors"]["list"]["result"]
>[number];

export function MyDoctorsList({ doctors }: { doctors: readonly MyDoctor[] }) {
  return (
    <ul>
      {doctors.map((doctor) => (
        <li
          key={doctor.doctorId}
          className="border-border flex flex-wrap items-center gap-3 border-t px-5 py-4"
        >
          <Avatar className="size-10">
            <AvatarImage src={avatarUrl(doctor.image, doctor.userId)} alt="" />
            <AvatarFallback>{doctor.name.charAt(0)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{doctor.name}</p>
            <p className="text-muted-foreground truncate text-xs">
              {[doctor.specialty, doctor.clinicName]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {doctor.nextAppointment && (
              <Link
                href={`/patient/appointments/${doctor.nextAppointment.id}`}
                className="mt-1 inline-flex min-h-11 items-center text-xs underline-offset-4 hover:underline"
              >
                Próxima cita:{" "}
                {new Intl.DateTimeFormat("es-MX", {
                  day: "numeric",
                  month: "long",
                  timeZone: "UTC",
                }).format(doctor.nextAppointment.date)}
                , {doctor.nextAppointment.time}
              </Link>
            )}
            {!doctor.canBook && (
              <p className="text-muted-foreground mt-1 text-xs">
                Para agendar, contacta al consultorio.
              </p>
            )}
          </div>
          {doctor.canBook && (
            <Button asChild variant="outline">
              <Link
                href={`/book-appointment/${doctor.doctorId}`}
                aria-label={`Agendar con ${doctor.name}`}
              >
                Agendar
              </Link>
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
