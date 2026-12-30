"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Mail, MapPin, Phone, Video } from "lucide-react";
import { AppointmentLocation } from "~/components/appointments/appointment-location";
import DashboardWrapper from "~/components/auth/DashboardWrapper";
import { specialtyLabel } from "~/components/doctors/directory-model";
import { ClinicPrivacyLink } from "~/components/legal/clinic-privacy-link";
import { ProductShell } from "~/components/shell/product-shell";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { api } from "~/trpc/react";
import {
  appointmentOptions,
  appointmentPlace,
  longDay,
  relativeDay,
  statusLabels,
  type PatientAppointment,
} from "../../_components/appointment-model";
import {
  AppointmentSheets,
  type AppointmentTask,
} from "../../_components/appointment-sheets";

export default function PatientAppointmentDetailPage() {
  const params = useParams<{ id: string }>();
  const appointmentId = params?.id;
  const query = api.appointments.getById.useQuery(
    { id: appointmentId ?? "" },
    { enabled: Boolean(appointmentId) },
  );
  const appointment = query.data?.result;

  return (
    <DashboardWrapper allowedRoles={["PATIENT"]}>
      <ProductShell role="PATIENT">
        <div className="bg-background px-4 pt-2 pb-8 sm:px-8 sm:pt-6">
          <div className="mx-auto max-w-3xl space-y-4">
            <Link
              href="/patient/appointments"
              className="text-muted-foreground hover:text-foreground focus-visible:outline-ring -ml-1 inline-flex min-h-11 items-center gap-2 rounded-full px-1 text-sm focus-visible:outline-2"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Mis citas
            </Link>
            {query.isLoading ? (
              <div role="status" className="space-y-4">
                <span className="sr-only">Cargando tu cita…</span>
                <Skeleton className="h-64 rounded-3xl" />
                <Skeleton className="h-44 rounded-3xl" />
              </div>
            ) : appointment ? (
              <AppointmentContent appointment={appointment} />
            ) : (
              <Card role="alert" className="gap-4 rounded-3xl p-5 text-sm">
                <div>
                  <h1 className="text-lg font-semibold">Cita no disponible</h1>
                  <p className="text-muted-foreground mt-1 leading-6">
                    No pudimos abrir esta cita o ya no tienes acceso a ella.
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="w-fit"
                  onClick={() => void query.refetch()}
                >
                  Reintentar
                </Button>
              </Card>
            )}
          </div>
        </div>
      </ProductShell>
    </DashboardWrapper>
  );
}

function AppointmentContent({
  appointment,
}: {
  appointment: PatientAppointment;
}) {
  const [task, setTask] = useState<AppointmentTask>(null);
  const video = appointment.modality === "VIDEO";
  const { data: videoEnabled } = api.services.videoEnabled.useQuery(undefined, {
    enabled: video,
  });
  const now = new Date();
  const options = appointmentOptions(appointment, now);
  const location = {
    name: appointment.locationName ?? appointment.location?.name,
    address: appointment.locationAddress ?? appointment.location?.address,
    directions:
      appointment.locationDirections ?? appointment.location?.directions,
    latitude: appointment.locationLatitude ?? appointment.location?.latitude,
    longitude: appointment.locationLongitude ?? appointment.location?.longitude,
  };
  const mapsUrl = appointmentPlace({
    modality: appointment.modality,
    locationAddress: location.address,
    locationLatitude: location.latitude,
    locationLongitude: location.longitude,
  })?.mapsUrl;
  const phone = appointment.changePolicy?.phone || appointment.doctor.phone;
  const email = appointment.doctor.user.email;
  const minutes = appointment.duration ?? appointment.service?.duration;
  const soon =
    options.upcoming &&
    relativeDay(appointment.date, now, appointment.timezone);
  const roomOpen =
    video && Boolean(videoEnabled) && appointment.status === "CONFIRMED";
  const intake = [
    ["Síntomas", appointment.intakeSymptoms],
    ["Alergias", appointment.intakeAllergies],
    ["Medicamentos", appointment.intakeMedications],
    ["Contexto", appointment.intakeContext],
  ].filter(([, value]) => value);

  return (
    <>
      <Card className="gap-5 rounded-3xl p-5 sm:p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{statusLabels[appointment.status]}</Badge>
            {appointment.refundPending ? (
              <Badge variant="outline">Reembolso en proceso</Badge>
            ) : options.paidOnline ? (
              <Badge variant="outline">Pagado en línea</Badge>
            ) : (
              appointment.payments.length > 0 && (
                <Badge variant="outline">Anticipo reembolsado</Badge>
              )
            )}
            {soon && (
              <span className="text-muted-foreground text-sm">{soon}</span>
            )}
          </div>
          <h1 className="mt-3 text-2xl leading-tight font-semibold tracking-[-0.03em]">
            {longDay(appointment.date, now)}, {appointment.time}
          </h1>
          <p className="mt-2 text-base font-medium break-words">
            {appointment.doctor.user.name}
          </p>
          <p className="text-muted-foreground text-sm leading-6 break-words">
            {[
              specialtyLabel(appointment.doctor.specialty),
              appointment.service?.name,
              minutes && `${minutes} min`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {options.mustCall && (
          <p className="bg-muted rounded-xl px-4 py-3 text-sm leading-6">
            Para {options.canCancel ? "reprogramar" : "cancelar o reprogramar"},
            llama al consultorio.
          </p>
        )}
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          {roomOpen ? (
            <Button asChild size="lg" className="h-12 text-base sm:h-10">
              <a href={`/consulta/${appointment.id}`}>
                <Video />
                Abrir sala de espera
              </a>
            </Button>
          ) : options.upcoming && mapsUrl ? (
            <Button asChild size="lg" className="h-12 text-base sm:h-10">
              <a href={mapsUrl} target="_blank" rel="noopener noreferrer">
                <MapPin />
                Cómo llegar
              </a>
            </Button>
          ) : options.upcoming ? null : (
            <Button asChild size="lg" className="h-12 text-base sm:h-10">
              <Link href={`/book-appointment/${appointment.doctorId}`}>
                Agendar de nuevo
              </Link>
            </Button>
          )}
          {(options.canReschedule || options.canCancel) && (
            <div className="flex gap-2">
              {options.canReschedule && (
                <Button
                  variant="outline"
                  size="lg"
                  className="flex-1"
                  onClick={() => setTask({ kind: "reschedule", appointment })}
                >
                  Reprogramar
                </Button>
              )}
              {options.canCancel && (
                <Button
                  variant="ghost"
                  size="lg"
                  className="flex-1"
                  onClick={() => setTask({ kind: "cancel", appointment })}
                >
                  Cancelar
                </Button>
              )}
            </div>
          )}
          {video && appointment.status === "COMPLETED" && (
            <Button asChild variant="outline" size="lg">
              <Link href="/patient/medical-history?vista=recetas">
                Ver mis recetas
              </Link>
            </Button>
          )}
        </div>
      </Card>

      <Block title="Dónde será">
        {video ? (
          <p className="text-sm leading-6">
            Consulta por video. La sala se abre desde esta pantalla.
          </p>
        ) : (
          <AppointmentLocation location={location} />
        )}
      </Block>

      {(appointment.reason ?? intake.length > 0) && (
        <Block title="Lo que compartiste">
          <dl className="space-y-3 text-sm leading-6">
            {appointment.reason && (
              <div>
                <dt className="text-muted-foreground text-xs">Motivo</dt>
                <dd className="break-words whitespace-pre-wrap">
                  {appointment.reason}
                </dd>
              </div>
            )}
            {intake.map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground text-xs">{label}</dt>
                <dd className="break-words whitespace-pre-wrap">{value}</dd>
              </div>
            ))}
          </dl>
        </Block>
      )}

      <Block title="Consultorio">
        <div className="flex flex-wrap gap-2">
          {phone && (
            <Button asChild variant="outline">
              <a href={`tel:${phone}`}>
                <Phone />
                Llamar
              </a>
            </Button>
          )}
          {email && (
            <Button asChild variant="ghost">
              <a href={`mailto:${email}`}>
                <Mail />
                Escribir correo
              </a>
            </Button>
          )}
          {!phone && !email && (
            <p className="text-muted-foreground text-sm">
              No hay datos de contacto publicados.
            </p>
          )}
        </div>
        <ClinicPrivacyLink
          className="mt-3"
          doctorId={appointment.doctorId}
          clinicId={appointment.clinicId}
        />
      </Block>
      <AppointmentSheets task={task} onClose={() => setTask(null)} />
    </>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-3 rounded-3xl p-5 sm:p-6">
      <h2 className="text-base font-semibold">{title}</h2>
      <div>{children}</div>
    </Card>
  );
}
