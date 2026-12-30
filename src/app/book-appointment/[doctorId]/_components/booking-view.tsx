"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CircleAlert,
  MapPin,
} from "lucide-react";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { Checkbox } from "~/components/ui/checkbox";
import { Button } from "~/components/ui/button";
import {
  directoryReturnHref,
  visitorDirectoryHref,
} from "~/components/doctors/directory-navigation";
import {
  doctorInitials,
  priceLabel,
  specialtyLabel,
} from "~/components/doctors/directory-model";
import { AppointmentLocation } from "~/components/appointments/appointment-location";
import { formatMxn } from "~/server/domain/payments/payment-status";
import { BookingFrame } from "./booking-frame";
import { ServicePicker, ServicePickerSkeleton } from "./service-picker";
import {
  bookingErrors,
  bookingFieldIds,
  type BookingErrors,
  type BookingField,
} from "./booking-contact";
import {
  BookingFormArea,
  BookingFormField,
  FieldError,
} from "./booking-form-field";
import {
  dateLabel,
  shortDateLabel,
} from "~/components/appointments/day-format";
import {
  DateTimeSkeleton,
  DateTimeStep,
} from "~/components/appointments/day-time-picker";
import { useBookingStep } from "./use-booking-step";
import {
  ConsultationDetailsForm,
  type ConsultationDetails,
} from "./consultation-details";
import { authPageHref } from "~/components/auth/auth-navigation";
import { ClinicPrivacyLink } from "~/components/legal/clinic-privacy-link";
import { WaitlistJoin } from "~/components/waitlist/waitlist-join";
import { parseCalendarDate } from "~/components/ui/date-picker.utils";
import { api } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";

const steps = ["Consulta", "Fecha y hora", "Confirmar"] as const;
const todayInClinic = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

export function BookingView() {
  const { doctorId } = useParams<{ doctorId: string }>();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const isPatient = session?.user.role === "PATIENT";
  const from = searchParams.get("from");
  const directoryHref = isPatient
    ? directoryReturnHref(from)
    : visitorDirectoryHref(from);
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  // Going forward again after a back gesture never skips an unmet step.
  const { step, direction, start, advance, back } = useBookingStep(
    !serviceId ? 0 : !time ? 1 : 2,
  );
  const flow = useRef<HTMLDivElement>(null);
  const stepTitle = useRef<HTMLHeadingElement>(null);
  const confirmation = useRef<HTMLHeadingElement>(null);
  const [details, setDetails] = useState<ConsultationDetails>({
    symptoms: "",
    allergies: "",
    medications: "",
    context: "",
  });
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactConsent, setContactConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<BookingErrors>({});
  const [bookedId, setBookedId] = useState<string | null>(null);
  const [messageQueued, setMessageQueued] = useState(false);
  const [bookedLocation, setBookedLocation] = useState<{
    name: string;
    address: string;
    directions: string | null;
    mapsUrl: string;
  } | null>(null);
  const doctorQuery = api.doctor.getById.useQuery(
    { id: doctorId },
    { enabled: Boolean(doctorId) },
  );
  const doctor = doctorQuery.data?.result;
  const today = todayInClinic(doctor?.timezone ?? "America/Mexico_City");
  const initializedDoctorId = useRef<string | null>(null);
  const submitting = useRef(false);
  const lastDay = useMemo(() => {
    const end = new Date(`${today}T12:00:00.000Z`);
    end.setUTCDate(end.getUTCDate() + 30);
    return end.toISOString().slice(0, 10);
  }, [today]);
  const servicesQuery = api.services.publicGetByDoctor.useQuery(
    { doctorId },
    { enabled: Boolean(doctorId) },
  );
  // The ficha this clinic uses decides the name and phone of a signed-in patient.
  const contactQuery = api.guestBooking.bookingContact.useQuery(
    { doctorId },
    { enabled: isPatient && Boolean(doctorId) },
  );
  const contact = contactQuery.data?.result;
  const slotsQuery = api.schedule.getAvailableSlots.useQuery(
    {
      doctorId,
      serviceId: serviceId || undefined,
      startDate: today,
      endDate: lastDay,
    },
    { enabled: Boolean(doctor && serviceId) },
  );
  const create = api.guestBooking.publicCreate.useMutation();
  const [payDeposit, setPayDeposit] = useState(false);
  const depositQuery = api.stripeConnect.quote.useQuery(
    { doctorId, serviceId },
    { enabled: Boolean(serviceId) },
  );
  const deposit = depositQuery.data;
  const payingOnline = !!deposit && (deposit.required || payDeposit);
  const depositToken = searchParams.get("anticipo");
  const payment = api.stripeConnect.bookingStatus.useQuery(
    { token: depositToken ?? "", doctorId },
    {
      enabled: !!depositToken,
      refetchInterval: (query) =>
        ["AWAITING_PAYMENT", "REFUND_PENDING"].includes(query.state.data ?? "")
          ? 3000
          : false,
      retry: false,
    },
  );
  const paymentMessages = {
    AWAITING_PAYMENT:
      searchParams.get("checkout") === "regreso"
        ? "Si dejaste el pago pendiente, el horario se liberará al vencer la sesión de Stripe."
        : "Estamos verificando el pago con Stripe.",
    PAID: "Recibimos el anticipo. El consultorio debe confirmar el horario.",
    CONFIRMED: "Recibimos el anticipo y tu cita está confirmada.",
    CANCELLED: "La reserva ya no está activa. Puedes elegir un nuevo horario.",
    REFUND_PENDING:
      "La cita se canceló y estamos procesando la devolución a tu tarjeta.",
  };
  const services = useMemo(
    () => servicesQuery.data?.result ?? [],
    [servicesQuery.data?.result],
  );
  const service = services.find((item) => item.id === serviceId);
  useEffect(() => {
    if (
      !doctor ||
      initializedDoctorId.current === doctorId ||
      services.length === 0
    )
      return;
    if (initializedDoctorId.current !== null) {
      start(0);
      setServiceId("");
      setDate("");
      setTime("");
      setBookedId(null);
      setBookedLocation(null);
      setError(null);
      setDetails({ symptoms: "", allergies: "", medications: "", context: "" });
    }
    initializedDoctorId.current = doctorId;
    const params = searchParams;
    const suggestedServiceId = params.get("serviceId");
    if (!services.some((item) => item.id === suggestedServiceId)) {
      if (services.length === 1) setServiceId(services[0]!.id);
      return;
    }
    setServiceId(suggestedServiceId ?? "");
    // "paso=horario": the patient already picked this service in the profile.
    if (params.get("waitlist") === "1" || params.get("paso") === "horario")
      start(1);
    const suggestedDate = params.get("date") ?? "";
    const suggestedTime = params.get("time") ?? "";
    if (
      parseCalendarDate(suggestedDate) &&
      suggestedDate >= today &&
      suggestedDate <= lastDay &&
      /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(suggestedTime)
    ) {
      setDate(suggestedDate);
      setTime(suggestedTime);
      if (params.get("resume") === "1") start(1);
    }
  }, [doctor, doctorId, services, today, lastDay, searchParams, start]);
  useEffect(() => {
    if (!direction) return;
    stepTitle.current?.focus({ preventScroll: true });
    if ((flow.current?.getBoundingClientRect().top ?? 0) < 0)
      flow.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [step, direction]);
  useEffect(() => {
    if (!bookedId) return;
    confirmation.current?.focus({ preventScroll: true });
    flow.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [bookedId]);
  const slots = slotsQuery.data?.result ?? [];
  const dates = [
    ...new Set(slots.filter((slot) => slot.available).map((slot) => slot.date)),
  ].sort();
  // The first free day opens by itself, so the hours are visible at once.
  const activeDate = dates.includes(date) ? date : (dates[0] ?? "");
  const daySlots = slots
    .filter((slot) => slot.date === activeDate)
    .sort((a, b) => a.time.localeCompare(b.time));
  const selectedSlot = slotsQuery.data?.result?.find(
    (slot) => slot.date === date && slot.time === time && slot.available,
  );
  const selectedLocation = bookedLocation ?? selectedSlot?.location;
  const selectedSlotAvailable = Boolean(selectedSlot);
  const availabilityReady =
    !slotsQuery.isFetching && !slotsQuery.error && !slotsQuery.data?.error;
  const returnPath = `/book-appointment/${doctorId}?${new URLSearchParams({ serviceId, date, time, resume: "1", from: directoryHref })}`;
  const loginHref = authPageHref("/login", returnPath);
  const contactInput = {
    name: contactName,
    phone: contactPhone,
    email: contactEmail,
    symptoms: details.symptoms,
    consent: contactConsent,
  };
  const currentErrors = bookingErrors(contactInput, {
    knownPatient: isPatient,
  });
  const contactReady = !isPatient || Boolean(contact);
  const canAdvance =
    step === 0
      ? Boolean(service)
      : selectedSlotAvailable &&
        availabilityReady &&
        (step === 1 || (Boolean(service) && contactReady));

  const clearError = (field: BookingField) =>
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  /** On leaving a field, only complain about something already written. */
  const checkField = (field: "name" | "phone" | "email") => {
    if (contactInput[field].trim() && currentErrors[field])
      setFieldErrors((current) => ({
        ...current,
        [field]: currentErrors[field],
      }));
  };

  function blockedReason() {
    if (!contactReady)
      return contactQuery.isLoading
        ? "Estamos cargando tus datos…"
        : "No pudimos cargar tus datos. Recarga la página.";
    if (!availabilityReady) return "Estamos confirmando la disponibilidad…";
    return "Ese horario ya no está disponible. Vuelve atrás y elige otro.";
  }

  async function submit() {
    if (create.isPending || submitting.current) return;
    setError(null);
    if (step === 2) {
      setFieldErrors(currentErrors);
      const missing = bookingFieldIds.find(([field]) => currentErrors[field]);
      if (missing) {
        document.getElementById(missing[1])?.focus();
        return;
      }
    }
    if (!canAdvance) {
      if (step === 2) setError(blockedReason());
      return;
    }
    if (step < 2) {
      advance(step + 1);
      return;
    }
    submitting.current = true;
    let returned = false;
    try {
      const response = await create.mutateAsync({
        ...(isPatient
          ? {}
          : {
              name: contactName.trim(),
              phone: contactPhone,
              email: contactEmail.trim(),
            }),
        contactConsent,
        payDeposit: payingOnline,
        doctorId,
        serviceId,
        date,
        time,
        intake: {
          symptoms: details.symptoms.trim(),
          allergies: details.allergies.trim(),
          medications: details.medications.trim(),
          context: details.context.trim(),
        },
      });
      if (response.error && response.status === 409) {
        returned = true;
        void slotsQuery.refetch();
        back();
      }
      const appointment = unwrapTrpcResult(response);
      if (appointment.checkoutUrl) {
        window.location.assign(appointment.checkoutUrl);
        return;
      }
      setMessageQueued(appointment.messageQueued);
      setBookedId(appointment.id);
      setBookedLocation(selectedLocation ?? null);
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "No pudimos reservar ese horario.";
      setError(message);
      if (!returned && message.toLowerCase().includes("horario")) {
        void slotsQuery.refetch();
        back();
      }
    } finally {
      submitting.current = false;
    }
  }

  // Without a single free hour the next step is the waitlist, not "Continuar".
  const noHours =
    step === 1 && slotsQuery.isSuccess && !error && dates.length === 0;
  const inFlow = !depositToken && !bookedId;
  const doctorName = doctor?.user?.name ?? "Doctor";
  const when =
    selectedSlot &&
    `${shortDateLabel(selectedSlot.date)} · ${selectedSlot.time}`;
  const doctorSummary = doctor ? (
    <>
      <Avatar className="size-11 lg:size-12">
        <AvatarFallback>{doctorInitials(doctorName)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="line-clamp-2 text-sm leading-5 font-semibold break-words lg:line-clamp-none">
          {doctorName}
        </p>
        <p className="text-muted-foreground truncate text-xs">
          {specialtyLabel(doctor.specialty)}
        </p>
      </div>
    </>
  ) : doctorQuery.isLoading ? (
    <>
      <Skeleton className="size-11 shrink-0 rounded-full lg:size-12" />
      <div className="w-full space-y-2">
        <Skeleton className="h-4 w-40 max-w-full" />
        <Skeleton className="h-3 w-24" />
      </div>
    </>
  ) : (
    <p className="text-muted-foreground text-sm">Doctor no disponible</p>
  );
  const backClass =
    "text-foreground active:bg-accent focus-visible:ring-ring -ml-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none lg:hidden";

  return (
    <BookingFrame
      authenticated={status === "authenticated"}
      role={session?.user?.role === "DOCTOR" ? "DOCTOR" : "PATIENT"}
      portalHref={loginHref}
    >
      <div
        ref={flow}
        data-booking-flow={inFlow ? "" : undefined}
        className="bg-background text-foreground flex flex-1 flex-col px-4 pt-2 in-[.product-layout]:scroll-mt-14 sm:px-8 sm:py-6 lg:block lg:py-10"
      >
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col lg:block">
          <Link
            href={directoryHref}
            className="text-muted-foreground hover:text-foreground hidden min-h-11 items-center gap-2 text-sm font-medium lg:inline-flex"
          >
            <ArrowLeft className="size-4" /> Volver a doctores
          </Link>
          <div className="flex flex-1 flex-col lg:mt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-7">
            <div className="flex min-w-0 flex-1 flex-col lg:block">
              <div className="flex min-h-14 items-center gap-2 lg:hidden">
                {inFlow && step > 0 ? (
                  <button
                    type="button"
                    aria-label="Volver al paso anterior"
                    disabled={create.isPending}
                    onClick={() => {
                      setError(null);
                      back();
                    }}
                    className={backClass}
                  >
                    <ArrowLeft className="size-5" aria-hidden="true" />
                  </button>
                ) : (
                  <Link
                    href={directoryHref}
                    aria-label="Volver a doctores"
                    className={backClass}
                  >
                    <ArrowLeft className="size-5" aria-hidden="true" />
                  </Link>
                )}
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {doctorSummary}
                </div>
              </div>
              <h1 className="sr-only text-4xl font-semibold tracking-[-0.04em] lg:not-sr-only">
                Agenda con tranquilidad.
              </h1>
              <p className="text-muted-foreground mt-3 hidden max-w-xl text-sm leading-6 lg:block">
                Elige un horario y cuéntale al médico lo esencial antes de
                llegar.
              </p>
              {depositToken ? (
                <section className="border-border bg-card mt-5 space-y-4 rounded-3xl border p-6 lg:mt-8 lg:p-7">
                  <h2 className="text-xl font-semibold">Anticipo de la cita</h2>
                  <p role="status" className="text-muted-foreground text-sm">
                    {payment.data
                      ? paymentMessages[payment.data]
                      : payment.isPending
                        ? "Consultando el estado del anticipo…"
                        : "No pudimos consultar esta reserva."}
                  </p>
                  {payment.isError && (
                    <Button
                      onClick={() => void payment.refetch()}
                      variant="outline"
                    >
                      Reintentar
                    </Button>
                  )}
                  {payment.data === "CANCELLED" && (
                    <Button asChild>
                      <Link href={`/book-appointment/${doctorId}`}>
                        Elegir otro horario
                      </Link>
                    </Button>
                  )}
                  {session?.user.role === "PATIENT" && (
                    <Button asChild variant="outline">
                      <Link href="/patient/appointments">Ver mis citas</Link>
                    </Button>
                  )}
                </section>
              ) : bookedId ? (
                <section
                  data-flow-step="forward"
                  className="lg:border-border lg:bg-card flex flex-1 flex-col pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-6 lg:mt-8 lg:block lg:rounded-3xl lg:border lg:p-9 lg:shadow-sm"
                >
                  <div className="bg-muted text-foreground border-border flex size-14 items-center justify-center rounded-full border">
                    <Check className="size-6" aria-hidden="true" />
                  </div>
                  <h2
                    ref={confirmation}
                    tabIndex={-1}
                    className="mt-5 text-2xl font-semibold tracking-tight outline-none"
                  >
                    Solicitud enviada
                  </h2>
                  <p className="text-muted-foreground mt-2 text-base leading-7 sm:text-sm sm:leading-6">
                    {messageQueued
                      ? "Te enviaremos un WhatsApp con los datos de tu solicitud. El consultorio debe confirmar el horario."
                      : "El consultorio recibió tu solicitud y debe confirmar el horario."}
                  </p>
                  <div className="border-border bg-card lg:bg-muted mt-6 rounded-2xl border p-4 text-sm lg:border-transparent">
                    <p className="font-semibold break-words">{service?.name}</p>
                    <p className="text-muted-foreground mt-1">
                      {dateLabel(date)} · {time}
                    </p>
                    {selectedLocation && (
                      <div className="border-border mt-4 border-t pt-4 lg:hidden">
                        <AppointmentLocation location={selectedLocation} />
                      </div>
                    )}
                  </div>
                  <div className="mt-auto pt-6">
                    <Button
                      asChild
                      size="lg"
                      className="h-12 w-full text-base sm:h-10 sm:w-auto sm:text-sm"
                    >
                      <Link
                        href={
                          session?.user.role === "PATIENT"
                            ? `/patient/appointments/${bookedId}`
                            : directoryHref
                        }
                      >
                        {session?.user.role === "PATIENT"
                          ? "Ver mi solicitud"
                          : "Volver a doctores"}
                        <ArrowRight className="size-4" />
                      </Link>
                    </Button>
                  </div>
                </section>
              ) : (
                <section className="lg:border-border lg:bg-card flex flex-1 flex-col lg:mt-8 lg:block lg:overflow-clip lg:rounded-3xl lg:border lg:shadow-sm">
                  <ol
                    className="lg:border-border grid grid-cols-3 gap-2 pt-3 lg:border-b lg:px-8 lg:py-5"
                    aria-label="Progreso de la reserva"
                  >
                    {steps.map((label, index) => (
                      <li
                        key={label}
                        aria-current={index === step ? "step" : undefined}
                      >
                        <span
                          aria-hidden="true"
                          className={`block h-1 rounded-full transition-colors duration-200 ${index <= step ? "bg-foreground" : "bg-border"}`}
                        />
                        <span
                          className={`mt-2 block truncate text-xs font-medium ${index === step ? "text-foreground" : "text-muted-foreground"}`}
                        >
                          {label}
                        </span>
                      </li>
                    ))}
                  </ol>
                  <div
                    key={step}
                    data-flow-step={direction ?? undefined}
                    className="pt-6 pb-8 lg:px-8 lg:py-9"
                  >
                    {step === 0 && (
                      <>
                        <h2
                          ref={stepTitle}
                          tabIndex={-1}
                          className="text-2xl font-semibold tracking-tight outline-none lg:text-xl"
                        >
                          ¿Qué consulta necesitas?
                        </h2>
                        <div className="mt-5">
                          {doctorQuery.isLoading || servicesQuery.isLoading ? (
                            <ServicePickerSkeleton />
                          ) : !doctor ||
                            doctorQuery.error ||
                            doctorQuery.data?.error ? (
                            <div
                              className="bg-card border-border space-y-4 rounded-2xl border p-5 text-sm leading-6"
                              role="alert"
                            >
                              <p>
                                No encontramos a este doctor. Vuelve al
                                directorio para elegir otro.
                              </p>
                              {doctorQuery.isError ||
                              Boolean(
                                doctorQuery.data?.error &&
                                  doctorQuery.data.status >= 500,
                              ) ? (
                                <Button
                                  variant="outline"
                                  onClick={() => void doctorQuery.refetch()}
                                >
                                  Reintentar perfil
                                </Button>
                              ) : (
                                <Button asChild variant="outline">
                                  <Link href={directoryHref}>Ver doctores</Link>
                                </Button>
                              )}
                            </div>
                          ) : servicesQuery.isError ||
                            servicesQuery.data?.error ? (
                            <div role="alert" className="space-y-3">
                              <p className="text-sm">
                                No pudimos cargar los servicios.
                              </p>
                              <Button
                                variant="outline"
                                onClick={() => void servicesQuery.refetch()}
                                disabled={servicesQuery.isFetching}
                              >
                                Reintentar servicios
                              </Button>
                            </div>
                          ) : services.length === 0 ? (
                            <div className="bg-card border-border space-y-4 rounded-2xl border p-5 text-sm leading-6">
                              <p>
                                Este doctor todavía no tiene consultas
                                disponibles.
                              </p>
                              <Button asChild variant="outline">
                                <Link href={directoryHref}>
                                  Ver otros doctores
                                </Link>
                              </Button>
                            </div>
                          ) : (
                            <ServicePicker
                              services={services}
                              value={serviceId}
                              onChange={(value) => {
                                setServiceId(value);
                                setDate("");
                                setTime("");
                                setError(null);
                              }}
                            />
                          )}
                        </div>
                      </>
                    )}
                    {step === 1 && (
                      <>
                        <h2
                          ref={stepTitle}
                          tabIndex={-1}
                          className="text-2xl font-semibold tracking-tight outline-none lg:text-xl"
                        >
                          Elige fecha y hora
                        </h2>
                        <div className="mt-4">
                          {slotsQuery.isLoading ? (
                            <DateTimeSkeleton />
                          ) : slotsQuery.error || slotsQuery.data?.error ? (
                            <div role="alert" className="space-y-3">
                              <p className="text-sm">
                                No pudimos consultar los horarios.
                              </p>
                              <Button
                                variant="outline"
                                onClick={() => void slotsQuery.refetch()}
                              >
                                Reintentar disponibilidad
                              </Button>
                            </div>
                          ) : dates.length === 0 ? (
                            <div className="bg-card border-border space-y-4 rounded-2xl border p-5 text-sm leading-6">
                              <p role="status">
                                No hay horarios libres en el próximo mes.
                              </p>
                              <div className="flex flex-wrap gap-3">
                                {session?.user.role === "PATIENT" &&
                                serviceId ? (
                                  <WaitlistJoin
                                    key={`${doctorId}:${serviceId}`}
                                    doctorId={doctorId}
                                    serviceId={serviceId}
                                    today={today}
                                    firstDate={today}
                                    lastDate={lastDay}
                                  />
                                ) : status === "unauthenticated" &&
                                  serviceId ? (
                                  <Button
                                    asChild
                                    variant="outline"
                                    className="h-auto min-h-11 whitespace-normal"
                                  >
                                    <Link
                                      href={authPageHref(
                                        "/login",
                                        `/book-appointment/${doctorId}?${new URLSearchParams({ serviceId, waitlist: "1", from: directoryHref })}`,
                                      )}
                                    >
                                      Inicia sesión para la lista de espera
                                    </Link>
                                  </Button>
                                ) : null}
                                <Button asChild variant="ghost">
                                  <Link href={directoryHref}>
                                    Ver otros doctores
                                  </Link>
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <>
                              {time && !selectedSlotAvailable && !error && (
                                <p
                                  role="alert"
                                  className="bg-muted mb-5 rounded-xl p-4 text-sm"
                                >
                                  El horario sugerido ya no está libre. Elige
                                  otra hora.
                                </p>
                              )}
                              <DateTimeStep
                                dates={dates}
                                date={activeDate}
                                time={selectedSlotAvailable ? time : ""}
                                slots={daySlots}
                                min={today}
                                max={lastDay}
                                onDateChange={(value) => {
                                  setDate(value);
                                  setTime("");
                                  setError(null);
                                }}
                                onTimeChange={(value) => {
                                  setDate(activeDate);
                                  setTime(value);
                                  setError(null);
                                }}
                              />
                            </>
                          )}
                        </div>
                      </>
                    )}
                    {step === 2 && (
                      <>
                        <h2
                          ref={stepTitle}
                          tabIndex={-1}
                          className="text-2xl font-semibold tracking-tight outline-none lg:text-xl"
                        >
                          Revisa y confirma
                        </h2>
                        <div className="mt-5">
                          <BookingFormArea>
                            <div className="border-border bg-card space-y-3 rounded-2xl border p-4 text-sm lg:hidden">
                              <div className="flex items-start justify-between gap-4">
                                <p className="min-w-0 font-semibold break-words">
                                  {service?.name}
                                </p>
                                <p className="shrink-0 font-semibold tabular-nums">
                                  {service && priceLabel(Number(service.price))}
                                </p>
                              </div>
                              {date && (
                                <p className="flex items-center gap-2">
                                  <CalendarDays
                                    className="text-muted-foreground size-4 shrink-0"
                                    aria-hidden="true"
                                  />
                                  {dateLabel(date)} · {time}
                                </p>
                              )}
                              {service?.modality === "VIDEO" ? (
                                <p className="text-muted-foreground">
                                  Tu consulta será por video. Podrás entrar
                                  desde la confirmación o el portal.
                                </p>
                              ) : (
                                selectedLocation?.address && (
                                  <p className="flex items-start gap-2">
                                    <MapPin
                                      className="text-muted-foreground mt-0.5 size-4 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span className="min-w-0 break-words">
                                      {selectedLocation.name}
                                      <span className="text-muted-foreground block">
                                        {selectedLocation.address}
                                      </span>
                                    </span>
                                  </p>
                                )
                              )}
                            </div>
                            <div className="grid gap-4 sm:grid-cols-2">
                              <BookingFormField
                                id="booking-name"
                                label="Tu nombre"
                                error={fieldErrors.name}
                              >
                                <Input
                                  id="booking-name"
                                  autoComplete="name"
                                  autoCapitalize="words"
                                  enterKeyHint="next"
                                  value={
                                    isPatient
                                      ? (contact?.name ?? "")
                                      : contactName
                                  }
                                  readOnly={isPatient}
                                  required
                                  maxLength={120}
                                  aria-invalid={Boolean(fieldErrors.name)}
                                  aria-describedby={
                                    fieldErrors.name
                                      ? "booking-name-error"
                                      : undefined
                                  }
                                  onBlur={() => checkField("name")}
                                  onChange={(event) => {
                                    setContactName(event.target.value);
                                    clearError("name");
                                  }}
                                  disabled={create.isPending}
                                />
                              </BookingFormField>
                              <BookingFormField
                                id="booking-phone"
                                label="Teléfono con lada"
                                error={fieldErrors.phone}
                              >
                                <Input
                                  id="booking-phone"
                                  type="tel"
                                  inputMode="tel"
                                  autoComplete="tel"
                                  enterKeyHint="next"
                                  placeholder="614 000 0000"
                                  value={
                                    isPatient
                                      ? (contact?.phone ?? "")
                                      : contactPhone
                                  }
                                  readOnly={isPatient}
                                  required
                                  maxLength={40}
                                  aria-invalid={Boolean(fieldErrors.phone)}
                                  aria-describedby={
                                    fieldErrors.phone
                                      ? "booking-phone-error"
                                      : undefined
                                  }
                                  onBlur={() => checkField("phone")}
                                  onChange={(event) => {
                                    setContactPhone(event.target.value);
                                    clearError("phone");
                                  }}
                                  disabled={create.isPending}
                                />
                              </BookingFormField>
                              {!isPatient && (
                                <BookingFormField
                                  id="booking-email"
                                  label="Correo"
                                  error={fieldErrors.email}
                                  className="sm:col-span-2"
                                >
                                  <Input
                                    id="booking-email"
                                    type="email"
                                    inputMode="email"
                                    autoComplete="email"
                                    autoCapitalize="none"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    enterKeyHint="next"
                                    placeholder="nombre@correo.com"
                                    value={contactEmail}
                                    required
                                    maxLength={254}
                                    aria-invalid={Boolean(fieldErrors.email)}
                                    aria-describedby={
                                      fieldErrors.email
                                        ? "booking-email-error"
                                        : undefined
                                    }
                                    onBlur={() => checkField("email")}
                                    onChange={(event) => {
                                      setContactEmail(event.target.value);
                                      clearError("email");
                                    }}
                                    disabled={create.isPending}
                                  />
                                </BookingFormField>
                              )}
                              {isPatient &&
                              !contact &&
                              !contactQuery.isLoading ? (
                                <div
                                  role="alert"
                                  className="space-y-2 sm:col-span-2"
                                >
                                  <p className="text-sm">
                                    No pudimos cargar tus datos.
                                  </p>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    disabled={contactQuery.isFetching}
                                    onClick={() => void contactQuery.refetch()}
                                  >
                                    Reintentar
                                  </Button>
                                </div>
                              ) : (
                                <p className="text-muted-foreground text-xs leading-5 sm:col-span-2">
                                  {isPatient
                                    ? "Usamos el nombre y teléfono de tu ficha con este consultorio."
                                    : "No necesitas crear una cuenta. Tu doctor puede invitarte a abrirla después."}
                                </p>
                              )}
                            </div>
                            <ConsultationDetailsForm
                              value={details}
                              onChange={(value) => {
                                setDetails(value);
                                if (value.symptoms !== details.symptoms)
                                  clearError("symptoms");
                              }}
                              disabled={create.isPending}
                              symptomsError={fieldErrors.symptoms}
                            />
                            <div className="space-y-2">
                              <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-sm leading-6">
                                <Checkbox
                                  id="booking-consent"
                                  className="mt-0.5"
                                  checked={contactConsent}
                                  aria-invalid={Boolean(fieldErrors.consent)}
                                  aria-describedby={
                                    fieldErrors.consent
                                      ? "booking-consent-error"
                                      : undefined
                                  }
                                  onCheckedChange={(value) => {
                                    setContactConsent(value === true);
                                    clearError("consent");
                                  }}
                                  disabled={create.isPending}
                                />
                                <span>
                                  Autorizo recibir por WhatsApp los avisos de mi
                                  cita y la invitación al portal.{" "}
                                  <span className="text-muted-foreground">
                                    {isPatient
                                      ? "Es opcional."
                                      : "Es necesario para reservar sin cuenta."}
                                  </span>
                                </span>
                              </label>
                              <FieldError id="booking-consent-error">
                                {fieldErrors.consent}
                              </FieldError>
                            </div>
                            {deposit && service && (
                              <div className="border-border space-y-3 border-t pt-5 text-sm">
                                <h3 className="font-semibold">
                                  Pago de la consulta
                                </h3>
                                <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 tabular-nums">
                                  <dt>Anticipo con tarjeta</dt>
                                  <dd>{formatMxn(deposit.amountCents)}</dd>
                                  <dt>Restante en consultorio</dt>
                                  <dd>
                                    {formatMxn(
                                      payingOnline
                                        ? deposit.remainingCents
                                        : deposit.remainingCents +
                                            deposit.amountCents,
                                    )}
                                  </dd>
                                </dl>
                                {deposit.required ? (
                                  <p className="text-muted-foreground">
                                    El anticipo es obligatorio para reservar.
                                  </p>
                                ) : (
                                  <label className="flex min-h-11 cursor-pointer items-center gap-3">
                                    <Checkbox
                                      checked={payDeposit}
                                      onCheckedChange={(checked) =>
                                        setPayDeposit(checked === true)
                                      }
                                    />
                                    Quiero pagar el anticipo en línea
                                  </label>
                                )}
                              </div>
                            )}
                            <div className="space-y-2 lg:hidden">
                              {!deposit && (
                                <p className="text-muted-foreground text-xs leading-5">
                                  La solicitud queda pendiente hasta que el
                                  consultorio la confirme.
                                </p>
                              )}
                              <ClinicPrivacyLink doctorId={doctorId} />
                            </div>
                          </BookingFormArea>
                        </div>
                      </>
                    )}
                  </div>
                  <div
                    data-booking-actions
                    hidden={noHours}
                    className="bg-background/95 lg:bg-card/95 border-border sticky bottom-0 z-10 -mx-4 mt-auto border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:-mx-8 sm:px-8 lg:mx-0 lg:py-4"
                  >
                    {error && (
                      <p
                        role="alert"
                        className="bg-muted text-foreground mb-3 flex items-start gap-2 rounded-xl px-4 py-3 text-sm"
                      >
                        <CircleAlert
                          className="mt-0.5 size-4 shrink-0"
                          aria-hidden="true"
                        />
                        {error}
                      </p>
                    )}
                    <div className="lg:flex lg:items-center lg:justify-between lg:gap-3">
                      <div
                        aria-live="polite"
                        className="mb-3 flex min-h-10 items-center justify-between gap-4 text-sm leading-5 lg:hidden [@media(max-height:28rem)]:hidden"
                      >
                        {service ? (
                          <>
                            <div className="min-w-0">
                              <p className="truncate font-medium">
                                {service.name}
                              </p>
                              <p className="text-muted-foreground truncate">
                                {when ??
                                  (step === 0
                                    ? `${service.duration} minutos`
                                    : dates.length
                                      ? "Elige una hora"
                                      : "Sin horario")}
                              </p>
                            </div>
                            <p className="shrink-0 font-semibold tabular-nums">
                              {priceLabel(Number(service.price))}
                            </p>
                          </>
                        ) : (
                          <p className="text-muted-foreground">
                            Elige una consulta para ver los horarios.
                          </p>
                        )}
                      </div>
                      {step > 0 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          className="hidden lg:inline-flex"
                          disabled={create.isPending}
                          onClick={() => {
                            setError(null);
                            back();
                          }}
                        >
                          Atrás
                        </Button>
                      ) : (
                        <span className="text-muted-foreground hidden text-xs lg:block">
                          Sin cargos por explorar horarios
                        </span>
                      )}
                      <Button
                        size="lg"
                        className="h-12 w-full text-base lg:h-10 lg:w-auto lg:px-5 lg:text-sm"
                        type="button"
                        onClick={() => void submit()}
                        disabled={
                          (step < 2 && !canAdvance) ||
                          create.isPending ||
                          (step === 2 && depositQuery.isPending)
                        }
                      >
                        {create.isPending
                          ? "Enviando…"
                          : step === 2
                            ? payingOnline
                              ? "Continuar al pago"
                              : "Solicitar cita"
                            : "Continuar"}
                        <ArrowRight className="size-4" />
                      </Button>
                    </div>
                  </div>
                </section>
              )}
            </div>
            <aside className="border-border bg-card hidden rounded-3xl border p-6 lg:sticky lg:top-6 lg:block">
              <p className="text-muted-foreground text-xs font-medium">
                Tu especialista
              </p>
              <div className="mt-4 flex items-center gap-3">
                {doctorSummary}
              </div>
              <div className="border-border mt-6 border-t pt-5 text-sm">
                {service ? (
                  <p className="font-medium break-words">
                    {service.name} · {service.duration} min ·{" "}
                    {priceLabel(Number(service.price))}
                  </p>
                ) : (
                  <p className="text-muted-foreground">
                    Tu selección aparecerá aquí.
                  </p>
                )}
                {date && (
                  <p className="text-muted-foreground mt-2 flex items-center gap-2">
                    <CalendarDays className="size-4 shrink-0" />{" "}
                    {dateLabel(date)} {time && `· ${time}`}
                  </p>
                )}
              </div>
              {service?.modality === "VIDEO" && (
                <p className="text-muted-foreground mt-4 text-sm">
                  Tu consulta será por video. Podrás entrar desde la
                  confirmación o el portal.
                </p>
              )}
              {selectedLocation && (
                <div className="mt-5 border-t pt-4">
                  <AppointmentLocation location={selectedLocation} />
                </div>
              )}
              {!deposit && !depositToken && (
                <p className="text-muted-foreground mt-6 text-xs leading-5">
                  La solicitud queda pendiente hasta que el consultorio la
                  confirme.
                </p>
              )}
              <ClinicPrivacyLink doctorId={doctorId} className="mt-4" />
            </aside>
          </div>
        </div>
      </div>
    </BookingFrame>
  );
}
