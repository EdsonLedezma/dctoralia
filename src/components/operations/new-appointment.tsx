"use client";

import { useDeferredValue, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { api } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";
import { WaitlistJoin } from "~/components/waitlist/waitlist-join";
import { OperationsShell } from "./operations-shell";
import { PossibleDuplicate } from "./possible-duplicate";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Checkbox } from "~/components/ui/checkbox";
import { DatePicker } from "~/components/ui/date-picker";
import { SegmentedControl } from "~/components/ui/segmented-control";
import { TimeSlotPicker } from "~/components/ui/time-slot-picker";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "~/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

const todayInClinic = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

type SelectedPatient = { id: string; name: string; phone: string };
const patientModes = [
  { value: "existing", label: "Mis pacientes" },
  { value: "new", label: "Persona nueva" },
] as const;
const setupSteps = [
  {
    key: "hasLocation",
    label: "Agrega la dirección de tu consultorio",
    href: "/dashboard/workspace",
    action: "Consultorio",
  },
  {
    key: "hasService",
    label: "Crea al menos un servicio",
    href: "/dashboard/services",
    action: "Servicios",
  },
  {
    key: "hasSchedule",
    label: "Define los días y horas en que atiendes",
    href: "/dashboard/schedule",
    action: "Horarios",
  },
] as const;

export function NewAppointment() {
  const router = useRouter();
  const requestedPatientId = useSearchParams().get("patientId") ?? "";
  const context = api.guestBooking.staffContext.useQuery();
  const doctors = context.data?.result?.doctors ?? [];
  const [selectedDoctor, setSelectedDoctor] = useState("");
  const [selectedService, setSelectedService] = useState("");
  const doctorId =
    selectedDoctor ||
    context.data?.result?.defaultDoctorId ||
    doctors[0]?.id ||
    "";
  const doctor = doctors.find((item) => item.id === doctorId);
  const serviceId = selectedService || doctor?.services[0]?.id || "";
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const today = todayInClinic(
    context.data?.result?.timezone ?? "America/Mexico_City",
  );
  const [selectedDate, setDate] = useState("");
  const date = selectedDate || today;
  const [time, setTime] = useState("");
  const [contactConsent, setContactConsent] = useState(false);
  const [email, setEmail] = useState("");
  const [mode, setMode] =
    useState<(typeof patientModes)[number]["value"]>("existing");
  const [selected, setSelected] = useState<SelectedPatient | null>(null);
  const [useRequested, setUseRequested] = useState(true);
  const [missingPhone, setMissingPhone] = useState("");
  const [search, setSearch] = useState("");
  const [duplicate, setDuplicate] = useState("");
  const [error, setError] = useState("");
  const requested = api.patients.getById.useQuery(
    { id: requestedPatientId },
    { enabled: !!requestedPatientId },
  );
  const requestedPatient = requested.data?.result;
  const patient =
    mode === "new"
      ? null
      : (selected ??
        (useRequested && requestedPatient
          ? {
              id: requestedPatient.id,
              name: requestedPatient.user.name,
              phone: requestedPatient.phone,
            }
          : null));
  const searchTerm = useDeferredValue(search.trim());
  const contacts = api.guestBooking.contacts.useQuery(
    { search: searchTerm || undefined, doctorId },
    {
      enabled: !!doctorId && mode === "existing" && !patient,
      retry: false,
      placeholderData: (previous) => previous,
    },
  );
  const isReceptionist = context.data?.result?.isReceptionist ?? false;
  const missingSetup = doctor
    ? setupSteps.filter((step) => !doctor.setup[step.key])
    : [];
  function choosePatient(next: SelectedPatient | null) {
    setSelected(next);
    setUseRequested(false);
    setMissingPhone("");
    setDuplicate("");
    setError("");
  }
  const slots = api.schedule.getAvailableSlots.useQuery(
    { doctorId, serviceId, startDate: date, endDate: date, staff: true },
    { enabled: !!doctorId && !!serviceId && !!date },
  );
  const daySlots = (slots.data?.result ?? []).filter(
    (slot) => slot.date === date,
  );
  const available = daySlots
    .filter((slot) => slot.available)
    .map((slot) => slot.time);
  const unavailable = daySlots
    .filter((slot) => !slot.available)
    .map((slot) => slot.time);
  const create = api.guestBooking.staffCreate.useMutation();
  const updateDetails = api.patients.updateDetails.useMutation();
  const saving = create.isPending || updateDetails.isPending;
  const selectDoctor = api.agendaAdministrator.selectDoctor.useMutation();
  const utils = api.useUtils();
  async function save(allowDuplicate: boolean) {
    if (saving || !available.includes(time)) return;
    setError("");
    try {
      if (isReceptionist)
        unwrapTrpcResult(await selectDoctor.mutateAsync({ doctorId }));
      if (patient && !patient.phone)
        unwrapTrpcResult(
          await updateDetails.mutateAsync({
            patientId: patient.id,
            phone: missingPhone,
          }),
        );
      const response = await create.mutateAsync({
        name: patient?.name ?? name,
        phone: patient ? patient.phone || missingPhone : phone,
        email: patient ? undefined : email.trim() || undefined,
        doctorId,
        serviceId,
        date,
        time,
        contactConsent,
        existingPatientId: patient?.id,
        allowDuplicate,
      });
      if (response.error === "POSSIBLE_DUPLICATE") {
        setDuplicate(response.message);
        return;
      }
      unwrapTrpcResult(response);
      await Promise.all([
        utils.appointments.listMine.invalidate(),
        utils.doctor.getMyPatients.invalidate(),
        utils.guestBooking.contacts.invalidate(),
      ]);
      toast.success(
        "Cita registrada. Confírmala desde la agenda para avisar al paciente.",
      );
      router.replace("/dashboard/appointments");
    } catch (cause: unknown) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo registrar la cita.",
      );
      void slots.refetch();
    }
  }
  return (
    <OperationsShell>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open && !saving) router.replace("/dashboard/appointments");
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Nueva cita</DialogTitle>
            <DialogDescription>
              Elige a uno de tus pacientes o registra a una persona nueva.
            </DialogDescription>
          </DialogHeader>
          {context.isLoading ? (
            <p role="status" className="py-5 text-sm">
              Preparando agenda…
            </p>
          ) : context.isError || context.data?.error ? (
            <div role="alert" className="space-y-3">
              <p className="text-sm">No pudimos cargar el consultorio.</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void context.refetch()}
              >
                Reintentar
              </Button>
            </div>
          ) : (
            <form
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                void save(false);
              }}
              className="space-y-4"
            >
              {missingSetup.length > 0 && (
                <section className="border-border bg-muted space-y-3 rounded-2xl border p-4 text-sm">
                  <p className="font-medium">
                    {isReceptionist
                      ? "El doctor aún debe completar su agenda"
                      : "Falta poco para recibir citas"}
                  </p>
                  <ul className="space-y-2">
                    {missingSetup.map((step) => (
                      <li
                        key={step.key}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <span>{step.label}</span>
                        {!isReceptionist && (
                          <Button
                            asChild
                            variant="outline"
                            className="min-h-11"
                          >
                            <Link href={step.href}>Ir a {step.action}</Link>
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <SegmentedControl
                label="Paciente de la cita"
                value={mode}
                options={patientModes}
                disabled={saving}
                onValueChange={(value) => {
                  setMode(value);
                  choosePatient(null);
                }}
              />
              {mode === "new" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="quick-name">Nombre</Label>
                    <Input
                      id="quick-name"
                      autoComplete="off"
                      value={name}
                      required
                      minLength={2}
                      maxLength={120}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="quick-phone">Teléfono</Label>
                    <Input
                      id="quick-phone"
                      type="tel"
                      autoComplete="off"
                      value={phone}
                      required
                      maxLength={40}
                      onChange={(event) => {
                        setPhone(event.target.value);
                        setDuplicate("");
                      }}
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="quick-email">Correo (opcional)</Label>
                    <Input
                      id="quick-email"
                      type="email"
                      autoComplete="off"
                      value={email}
                      maxLength={254}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                  </div>
                </div>
              ) : patient ? (
                <div className="border-border space-y-3 rounded-2xl border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <Check aria-hidden className="size-4 shrink-0" />
                      <span className="min-w-0">
                        <strong className="block truncate font-medium">
                          {patient.name}
                        </strong>
                        <span className="text-muted-foreground">
                          {patient.phone || "Sin teléfono"}
                        </span>
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11"
                      disabled={saving}
                      onClick={() => choosePatient(null)}
                    >
                      Cambiar
                    </Button>
                  </div>
                  {!patient.phone &&
                    (isReceptionist ? (
                      <p role="alert">
                        Pide al doctor que agregue el teléfono en su expediente
                        para poder agendar.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        <Label htmlFor="missing-phone">
                          Agrega su teléfono
                        </Label>
                        <Input
                          id="missing-phone"
                          type="tel"
                          autoComplete="off"
                          required
                          maxLength={40}
                          value={missingPhone}
                          onChange={(event) =>
                            setMissingPhone(event.target.value)
                          }
                        />
                      </div>
                    ))}
                </div>
              ) : requested.isLoading && useRequested ? (
                <p role="status" className="text-muted-foreground text-sm">
                  Cargando paciente…
                </p>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="patient-search">Paciente</Label>
                  <Input
                    id="patient-search"
                    placeholder="Buscar por nombre, teléfono o correo"
                    autoComplete="off"
                    maxLength={100}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  {contacts.isError || contacts.data?.error ? (
                    <div role="alert" className="space-y-2 text-sm">
                      <p>No pudimos cargar tus pacientes.</p>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void contacts.refetch()}
                      >
                        Reintentar
                      </Button>
                    </div>
                  ) : contacts.isLoading ? (
                    <p role="status" className="text-muted-foreground text-sm">
                      Cargando pacientes…
                    </p>
                  ) : contacts.data?.result?.length ? (
                    <ul
                      aria-label="Pacientes"
                      className="border-border divide-border max-h-56 divide-y overflow-y-auto rounded-2xl border"
                    >
                      {contacts.data.result.map((contact) => (
                        <li key={contact.id}>
                          <button
                            type="button"
                            className="hover:bg-accent focus-visible:outline-ring flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2"
                            onClick={() =>
                              choosePatient({
                                id: contact.id,
                                name: contact.user.name,
                                phone: contact.phone,
                              })
                            }
                          >
                            <span className="min-w-0">
                              <span className="block truncate font-medium">
                                {contact.user.name}
                              </span>
                              <span className="text-muted-foreground block truncate">
                                {[
                                  contact.phone,
                                  contact.user.email ?? contact.contactEmail,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                            {!contact.isPatient && (
                              <span className="text-muted-foreground shrink-0 text-xs">
                                Contacto
                              </span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      {searchTerm
                        ? "Sin resultados. Prueba con otro dato o elige Persona nueva."
                        : "Aún no hay pacientes en esta agenda. Elige Persona nueva para registrar al primero."}
                    </p>
                  )}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="quick-doctor">Doctor</Label>
                  <Select
                    value={doctorId}
                    onValueChange={(value) => {
                      setSelectedDoctor(value);
                      choosePatient(null);
                      setSearch("");
                      setSelectedService("");
                      setTime("");
                    }}
                  >
                    <SelectTrigger id="quick-doctor" className="w-full">
                      <SelectValue placeholder="Seleccionar" />
                    </SelectTrigger>
                    <SelectContent>
                      {doctors.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.user.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="quick-service">Servicio</Label>
                  <Select
                    value={serviceId}
                    onValueChange={(value) => {
                      setSelectedService(value);
                      setTime("");
                    }}
                  >
                    <SelectTrigger id="quick-service" className="w-full">
                      <SelectValue placeholder="Seleccionar" />
                    </SelectTrigger>
                    <SelectContent>
                      {doctor?.services.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                          {item.modality === "VIDEO" && " · Por video"} ·{" "}
                          {item.duration} min
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DatePicker
                label="Fecha de la cita"
                value={date}
                min={today}
                onValueChange={(value) => {
                  setDate(value);
                  setTime("");
                }}
              />
              {slots.isFetching ? (
                <p role="status" className="text-muted-foreground text-sm">
                  Consultando horarios…
                </p>
              ) : slots.isError || slots.data?.error ? (
                <div role="alert" className="space-y-2 text-sm">
                  <p>No se pudo consultar disponibilidad.</p>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => void slots.refetch()}
                  >
                    Reintentar
                  </Button>
                </div>
              ) : (
                <TimeSlotPicker
                  selectedTime={time}
                  slots={available}
                  unavailableSlots={unavailable}
                  onSelectTime={setTime}
                />
              )}
              {patient && doctorId && serviceId && (
                <WaitlistJoin
                  key={`${doctorId}:${serviceId}:${patient.id}:${date}`}
                  doctorId={doctorId}
                  serviceId={serviceId}
                  patientId={patient.id}
                  today={today}
                  firstDate={date}
                  lastDate={date}
                />
              )}
              <label className="flex min-h-11 items-center gap-3 text-xs leading-5">
                <Checkbox
                  checked={contactConsent}
                  onCheckedChange={(value) => setContactConsent(value === true)}
                />
                <span>
                  El paciente autorizó avisos de su cita e invitación por
                  WhatsApp a este número.
                </span>
              </label>
              {duplicate && (
                <PossibleDuplicate
                  message={duplicate}
                  phone={phone}
                  doctorId={doctorId}
                  disabled={saving}
                  onSelect={(contact) => {
                    setMode("existing");
                    choosePatient({
                      id: contact.id,
                      name: contact.user.name,
                      phone: contact.phone,
                    });
                  }}
                  onContinue={() => void save(true)}
                />
              )}
              {error && (
                <p role="alert" className="text-sm">
                  {error}
                </p>
              )}
              <div className="flex justify-end gap-2 border-t pt-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => router.replace("/dashboard/appointments")}
                  disabled={saving}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={
                    saving ||
                    slots.isFetching ||
                    (mode === "new"
                      ? !name.trim() || !phone.trim()
                      : !patient ||
                        (!patient.phone &&
                          (isReceptionist || !missingPhone.trim()))) ||
                    !serviceId ||
                    !available.includes(time)
                  }
                >
                  {saving ? "Guardando…" : "Registrar cita"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </OperationsShell>
  );
}
