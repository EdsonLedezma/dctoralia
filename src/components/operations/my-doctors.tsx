"use client";
import Link from "next/link";
import {
  doctorInitials,
  specialtyLabel,
} from "~/components/doctors/directory-model";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { avatarUrl } from "~/lib/avatar-url";
import { type RouterOutputs } from "~/trpc/react";

type MyDoctor = NonNullable<
  RouterOutputs["patientDoctors"]["list"]["result"]
>[number];

export function MyDoctorsList({ doctors }: { doctors: readonly MyDoctor[] }) {
  return (
    <ul className="divide-border divide-y">
      {doctors.map((doctor) => (
        <li key={doctor.doctorId} className="flex items-center gap-3 p-4">
          <Avatar className="size-11">
            <AvatarImage src={avatarUrl(doctor.image, doctor.userId)} alt="" />
            <AvatarFallback className="text-sm">
              {doctorInitials(doctor.name)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="text-sm leading-5 font-medium break-words">
              {doctor.name}
            </p>
            <p className="text-muted-foreground line-clamp-2 text-xs leading-5">
              {[
                doctor.specialty && specialtyLabel(doctor.specialty),
                doctor.clinicName,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {!doctor.canBook && (
              <p className="text-muted-foreground text-xs leading-5">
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
