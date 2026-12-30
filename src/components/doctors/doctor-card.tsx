import Link from "next/link";
import { CalendarDays, MapPin, Star } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { avatarUrl } from "~/lib/avatar-url";
import {
  countLabel,
  doctorInitials,
  doctorPrice,
  doctorRating,
  nextAvailableLabel,
  priceLabel,
  specialtyLabel,
  type DirectoryDoctor,
} from "./directory-model";

export function DoctorCard({
  doctor,
  directoryHref = "/patient/doctors",
}: {
  doctor: DirectoryDoctor;
  directoryHref?: string;
}) {
  const name = doctor.user?.name ?? "Profesional de salud";
  const service = [...doctor.services]
    .filter((item) => item.isActive)
    .sort((a, b) => Number(a.price) - Number(b.price))[0];
  const price = doctorPrice(doctor);
  const rating = doctorRating(doctor);
  const reviews = doctor.totalReviews ?? doctor.reviews.length;
  const place = [...new Set([doctor.city, doctor.state])]
    .filter(Boolean)
    .join(", ");
  const bookingQuery = new URLSearchParams();
  bookingQuery.set("from", directoryHref);
  const profileHref = `/doctor/${doctor.id}?${new URLSearchParams({ from: directoryHref })}`;
  if (service) bookingQuery.set("serviceId", service.id);
  if (doctor.nextAvailable) {
    bookingQuery.set("date", doctor.nextAvailable.date);
    bookingQuery.set("time", doctor.nextAvailable.time);
  } else {
    bookingQuery.set("paso", "horario");
  }
  // A plain surface: a phone paints dozens of these, so no animated border.
  return (
    <article
      className="material-card text-card-foreground active:bg-accent/40 relative flex flex-col gap-4 rounded-[20px] border p-4 transition-colors sm:gap-5 sm:rounded-2xl sm:p-6"
      data-doctor-card={doctor.id}
    >
      <div className="flex min-w-0 items-start gap-3 sm:gap-4">
        <Avatar className="size-12 shrink-0 sm:size-14">
          {doctor.user?.image && (
            <AvatarImage
              src={avatarUrl(doctor.user.image, doctor.user.id)}
              alt=""
            />
          )}
          <AvatarFallback>{doctorInitials(name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-base leading-snug font-semibold tracking-tight break-words sm:line-clamp-none sm:text-lg">
            {/* The whole card opens the profile; the actions stay above it. */}
            <Link
              href={profileHref}
              className="focus-visible:after:ring-ring underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-[inherit] hover:underline focus-visible:after:ring-2"
            >
              {name}
            </Link>
          </h2>
          <p className="text-muted-foreground mt-0.5 text-sm">
            {specialtyLabel(doctor.specialty)}
          </p>
          <p className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="flex items-center gap-1">
              <Star
                className={`size-3.5 ${rating > 0 ? "text-foreground fill-current" : ""}`}
                aria-hidden="true"
              />
              {rating > 0 ? (
                <>
                  <span className="text-foreground font-medium">
                    {rating.toFixed(1)}
                  </span>
                  {reviews > 0 && (
                    <span>· {countLabel(reviews, "reseña", "reseñas")}</span>
                  )}
                </>
              ) : (
                "Sin reseñas"
              )}
            </span>
            {Boolean(doctor.experience) && (
              <span>
                {countLabel(doctor.experience ?? 0, "año", "años")} de
                experiencia
              </span>
            )}
          </p>
          <p className="text-muted-foreground mt-1.5 flex items-start gap-1.5 text-xs leading-5 sm:text-sm">
            <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              {place || "Ubicación por confirmar"}
              {doctor.address && (
                <span className="hidden text-xs leading-5 sm:block">
                  {doctor.address}
                </span>
              )}
            </span>
          </p>
        </div>
      </div>
      {doctor.about && (
        <p className="text-muted-foreground hidden text-sm leading-6 sm:line-clamp-2">
          {doctor.about}
        </p>
      )}
      <div className="border-border flex items-center justify-between gap-3 border-t pt-3 sm:pt-4">
        <div className="min-w-0 text-sm leading-5">
          <p className="text-foreground font-medium first-letter:uppercase">
            <span className="sr-only">Próxima cita: </span>
            {service
              ? nextAvailableLabel(doctor.nextAvailable)
              : "Sin consultas publicadas"}
          </p>
          {service && (
            <p className="text-muted-foreground tabular-nums">
              {price > 0 && "Desde "}
              {priceLabel(price)}
            </p>
          )}
        </div>
        <div className="relative z-10 flex shrink-0 gap-2">
          <Button
            asChild
            variant="outline"
            className={service ? "hidden sm:inline-flex" : undefined}
          >
            <Link href={profileHref}>Ver perfil</Link>
          </Button>
          {service && (
            <Button
              asChild
              metal={false}
              variant={doctor.nextAvailable ? "default" : "outline"}
            >
              <Link
                href={`/book-appointment/${doctor.id}?${bookingQuery}`}
                aria-label={`${doctor.nextAvailable ? "Agendar cita" : "Lista de espera"} con ${name}`}
              >
                {doctor.nextAvailable && (
                  <CalendarDays className="hidden sm:block" />
                )}
                {doctor.nextAvailable ? "Agendar" : "Lista de espera"}
              </Link>
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

export function DoctorCardSkeleton() {
  return (
    <div className="material-card flex flex-col gap-4 rounded-[20px] border p-4 sm:rounded-2xl sm:p-6">
      <div className="flex gap-3 sm:gap-4">
        <Skeleton className="size-12 shrink-0 rounded-full sm:size-14" />
        <div className="w-full space-y-2.5">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-3 w-2/5" />
        </div>
      </div>
      <div className="border-border flex items-center justify-between border-t pt-3 sm:pt-4">
        <div className="space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-20" />
        </div>
        <Skeleton className="h-11 w-24 rounded-full" />
      </div>
    </div>
  );
}
