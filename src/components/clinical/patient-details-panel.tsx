"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarPlus, PencilLine, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import {
  PatientAccessDialog,
  patientAccessLabel,
} from "~/components/operations/patient-access-dialog";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { DatePicker } from "~/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { api, type RouterOutputs } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";

type Patient = NonNullable<
  RouterOutputs["clinical"]["patientTimeline"]["result"]
>["patient"];

const genders = [
  { value: "masculino", label: "Masculino" },
  { value: "femenino", label: "Femenino" },
  { value: "otro", label: "Otro" },
];

export function PatientDetailsPanel({
  patient,
  doctorId,
}: {
  patient: Patient;
  doctorId: string;
}) {
  const [editing, setEditing] = useState(false);
  const [accessOpen, setAccessOpen] = useState(false);
  const accessLabel = patientAccessLabel(patient);
  const rows = [
    ["Teléfono", patient.phone],
    ["Correo", patient.user.email ?? patient.contactEmail],
    ["Domicilio", patient.address],
  ] as const;

  return (
    <section className="border-border bg-card space-y-4 rounded-lg border p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">Datos del paciente</h2>
          <Badge variant="outline">
            {!patient.isPatient
              ? "Contacto"
              : patient.portalActive
                ? "Con acceso"
                : "Paciente"}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="min-h-11">
            <Link href={`/dashboard/appointments/new?patientId=${patient.id}`}>
              <CalendarPlus className="size-4" />
              Agendar cita
            </Link>
          </Button>
          {accessLabel && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setAccessOpen(true)}
            >
              <UserRoundPlus className="size-4" />
              {accessLabel}
            </Button>
          )}
          {!patient.detailsManagedByPatient && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setEditing(true)}
            >
              <PencilLine className="size-4" />
              Editar datos
            </Button>
          )}{" "}
        </div>
      </div>
      <dl className="grid gap-4 text-sm sm:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="mt-1 wrap-break-word">
              {value?.trim() ? value : "Sin registrar"}
            </dd>
          </div>
        ))}
      </dl>
      {patient.detailsManagedByPatient && (
        <p className="text-muted-foreground text-sm">
          Lo administra el paciente desde su cuenta.
        </p>
      )}
      <PatientAccessDialog
        target={
          accessOpen
            ? {
                patientId: patient.id,
                doctorId,
                name: patient.user.name,
                isPatient: patient.isPatient,
                portalActive: patient.portalActive,
                invited: patient.invited,
              }
            : null
        }
        onClose={() => setAccessOpen(false)}
      />
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DetailsForm patient={patient} onClose={() => setEditing(false)} />
        </DialogContent>
      </Dialog>
    </section>
  );
}

function DetailsForm({
  patient,
  onClose,
}: {
  patient: Patient;
  onClose: () => void;
}) {
  const [initial] = useState(() => ({
    name: patient.user.name,
    phone: patient.phone,
    contactEmail: patient.contactEmail ?? "",
    birthDate: patient.birthDate?.toISOString().slice(0, 10) ?? "",
    gender: patient.gender ?? "",
    address: patient.address ?? "",
  }));
  const [form, setForm] = useState(initial);
  const [error, setError] = useState("");
  const update = api.patients.updateDetails.useMutation();
  const utils = api.useUtils();
  const change = (field: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [field]: value }));
  const genderOptions =
    initial.gender && !genders.some(({ value }) => value === initial.gender)
      ? [...genders, { value: initial.gender, label: initial.gender }]
      : genders;

  async function save() {
    setError("");
    // Send only what changed, so a field the patient just edited is kept.
    const changed = (field: keyof typeof form) =>
      form[field].trim() === initial[field] ? undefined : form[field].trim();
    const birthDate = changed("birthDate");
    try {
      unwrapTrpcResult(
        await update.mutateAsync({
          patientId: patient.id,
          name: changed("name"),
          phone: changed("phone"),
          contactEmail: emptyAsNull(changed("contactEmail")),
          birthDate: birthDate ? new Date(`${birthDate}T12:00:00Z`) : undefined,
          gender: emptyAsNull(changed("gender")),
          address: emptyAsNull(changed("address")),
        }),
      );
      toast.success("Datos actualizados");
      await Promise.all([
        utils.clinical.patientTimeline.invalidate({ patientId: patient.id }),
        utils.doctor.getMyPatients.invalidate(),
        utils.guestBooking.contacts.invalidate(),
        utils.patients.getById.invalidate({ id: patient.id }),
      ]);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar.");
    }
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!update.isPending) void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>Editar datos</DialogTitle>
        <DialogDescription>
          {patient.portalActive
            ? "El paciente también puede actualizar estos datos desde su cuenta."
            : "El paciente podrá completarlos cuando active su cuenta."}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="details-name">Nombre completo</Label>
          <Input
            id="details-name"
            value={form.name}
            required
            minLength={2}
            maxLength={120}
            disabled={!patient.user.isGuest || update.isPending}
            aria-describedby={
              patient.user.isGuest ? undefined : "details-name-help"
            }
            onChange={(event) => change("name", event.target.value)}
          />
          {!patient.user.isGuest && (
            <p id="details-name-help" className="text-muted-foreground text-sm">
              Tiene cuenta activa: solo el paciente cambia su nombre.
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="details-phone">Teléfono</Label>
          <Input
            id="details-phone"
            type="tel"
            value={form.phone}
            required={!!initial.phone}
            maxLength={40}
            disabled={update.isPending}
            onChange={(event) => change("phone", event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="details-email">Correo de contacto</Label>
          <Input
            id="details-email"
            type="email"
            value={form.contactEmail}
            maxLength={254}
            disabled={update.isPending}
            onChange={(event) => change("contactEmail", event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <p aria-hidden className="text-sm leading-none font-medium">
            Fecha de nacimiento
          </p>
          <DatePicker
            purpose="birthdate"
            label="Fecha de nacimiento"
            value={form.birthDate}
            onValueChange={(value) => change("birthDate", value)}
            disabled={update.isPending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="details-gender">Género</Label>
          <Select
            value={form.gender}
            onValueChange={(value) => change("gender", value)}
            disabled={update.isPending}
          >
            <SelectTrigger id="details-gender" className="w-full">
              <SelectValue placeholder="Seleccionar" />
            </SelectTrigger>
            <SelectContent>
              {genderOptions.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="details-address">Domicilio</Label>
          <Input
            id="details-address"
            value={form.address}
            maxLength={300}
            disabled={update.isPending}
            onChange={(event) => change("address", event.target.value)}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={update.isPending}
          onClick={onClose}
        >
          Volver
        </Button>
        <Button type="submit" className="min-h-11" disabled={update.isPending}>
          {update.isPending ? "Guardando…" : "Guardar datos"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** undefined keeps the stored value; an emptied field clears it. */
function emptyAsNull(value: string | undefined) {
  return value === "" ? null : value;
}
