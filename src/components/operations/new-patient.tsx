"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save } from "lucide-react";
import DashboardWrapper from "~/components/auth/DashboardWrapper";
import { OperationsShell } from "./operations-shell";
import {
  PortalInvitationResult,
  type PortalInvitation,
} from "./portal-invitation-result";
import { PossibleDuplicate, type AgendaContact } from "./possible-duplicate";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { DatePicker } from "~/components/ui/date-picker";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { api } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";

const emptyForm = {
  name: "",
  phone: "",
  email: "",
  birthDate: "",
  gender: "",
  address: "",
};

export function NewPatient() {
  const [form, setForm] = useState(emptyForm);
  const [contactConsent, setContactConsent] = useState(false);
  const [sendInvitation, setSendInvitation] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<string | null>(null);
  const [saved, setSaved] = useState<{
    patientId: string;
    name: string;
    invitation: PortalInvitation | null;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const router = useRouter();
  const utils = api.useUtils();
  const register = api.patients.register.useMutation();
  const adopt = api.patients.adopt.useMutation();
  const change = (field: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (field === "phone") setDuplicate(null);
  };

  /** One request at a time, so a double click cannot create two fichas. */
  async function run(action: () => Promise<typeof saved>) {
    if (sending.current) return;
    sending.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if (!result) return;
      setSaved(result);
      setDuplicate(null);
      void utils.doctor.getMyPatients.invalidate();
      void utils.guestBooking.contacts.invalidate();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No pudimos guardar el paciente.",
      );
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  const save = (allowDuplicate: boolean) =>
    run(async () => {
      const name = form.name.trim();
      const response = await register.mutateAsync({
        name,
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        birthDate: form.birthDate
          ? new Date(`${form.birthDate}T12:00:00Z`)
          : undefined,
        gender: form.gender || undefined,
        address: form.address.trim() || undefined,
        contactConsent,
        sendInvitation,
        allowDuplicate,
      });
      if (response.error === "POSSIBLE_DUPLICATE") {
        setDuplicate(response.message);
        return null;
      }
      return { name, ...unwrapTrpcResult(response) };
    });

  const selectExisting = (contact: AgendaContact) =>
    run(async () => ({
      name: contact.user.name,
      patientId: contact.id,
      ...unwrapTrpcResult(
        await adopt.mutateAsync({
          patientId: contact.id,
          contactConsent,
          sendInvitation,
        }),
      ),
    }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save(false);
  };

  return (
    <DashboardWrapper allowedRoles={["DOCTOR"]}>
      <OperationsShell>
        <main className="mx-auto w-full max-w-3xl space-y-7 px-4 py-8 sm:px-8 sm:py-10">
          <header>
            <Button asChild variant="ghost" className="mb-4 -ml-3">
              <Link href="/dashboard/patients">
                <ArrowLeft className="size-4" />
                Pacientes
              </Link>
            </Button>
            <h1 className="text-3xl font-semibold tracking-tight">
              {saved ? `${saved.name} ya es tu paciente` : "Nuevo paciente"}
            </h1>
            <p className="text-muted-foreground mt-3 text-sm leading-6">
              {saved
                ? "Ya puedes agendarle una cita o completar su expediente."
                : "Con su nombre y teléfono es suficiente. Lo demás lo pueden completar después tú o el paciente."}
            </p>
          </header>
          {saved ? (
            <div className="space-y-5">
              {saved.invitation && (
                <PortalInvitationResult
                  invitation={saved.invitation}
                  patientName={saved.name}
                />
              )}
              <div className="flex flex-wrap gap-2">
                <Button asChild className="min-h-11">
                  <Link
                    href={`/dashboard/appointments/new?patientId=${saved.patientId}`}
                  >
                    Agendar cita
                  </Link>
                </Button>
                <Button asChild variant="outline" className="min-h-11">
                  <Link href={`/dashboard/patients/${saved.patientId}`}>
                    Ver expediente
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11"
                  onClick={() => {
                    setSaved(null);
                    setForm(emptyForm);
                    setContactConsent(false);
                  }}
                >
                  Registrar otro
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Contacto</CardTitle>
                  <p className="text-muted-foreground text-sm">
                    Los campos con * son obligatorios.
                  </p>
                </CardHeader>
                <CardContent className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="name">Nombre completo *</Label>
                    <Input
                      id="name"
                      autoComplete="off"
                      value={form.name}
                      onChange={(event) => change("name", event.target.value)}
                      required
                      minLength={2}
                      maxLength={120}
                      disabled={pending}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">Teléfono *</Label>
                    <Input
                      id="phone"
                      type="tel"
                      autoComplete="off"
                      required
                      maxLength={40}
                      value={form.phone}
                      onChange={(event) => change("phone", event.target.value)}
                      disabled={pending}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Correo (opcional)</Label>
                    <Input
                      id="email"
                      type="email"
                      autoComplete="off"
                      maxLength={254}
                      value={form.email}
                      onChange={(event) => change("email", event.target.value)}
                      disabled={pending}
                    />
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Datos personales</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-2">
                    <p aria-hidden className="text-sm leading-none font-medium">
                      Fecha de nacimiento (opcional)
                    </p>
                    <DatePicker
                      purpose="birthdate"
                      label="Fecha de nacimiento (opcional)"
                      value={form.birthDate}
                      onValueChange={(value) => change("birthDate", value)}
                      disabled={pending}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="gender">Género (opcional)</Label>
                    <Select
                      value={form.gender}
                      onValueChange={(value) => change("gender", value)}
                      disabled={pending}
                    >
                      <SelectTrigger id="gender" className="w-full">
                        <SelectValue placeholder="Seleccionar" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="masculino">Masculino</SelectItem>
                        <SelectItem value="femenino">Femenino</SelectItem>
                        <SelectItem value="otro">Otro</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="address">Domicilio (opcional)</Label>
                    <Input
                      id="address"
                      autoComplete="off"
                      maxLength={300}
                      value={form.address}
                      onChange={(event) =>
                        change("address", event.target.value)
                      }
                      disabled={pending}
                    />
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Acceso al portal</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1">
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <Checkbox
                      checked={sendInvitation}
                      disabled={pending}
                      onCheckedChange={(value) =>
                        setSendInvitation(value === true)
                      }
                    />
                    Enviar enlace para crear su contraseña
                  </label>
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <Checkbox
                      checked={contactConsent}
                      disabled={pending}
                      onCheckedChange={(value) =>
                        setContactConsent(value === true)
                      }
                    />
                    El paciente autorizó recibir mensajes por WhatsApp
                  </label>
                  <p className="text-muted-foreground text-sm leading-6">
                    Sin su autorización no enviamos mensajes: te daremos el
                    enlace para que tú se lo compartas.
                  </p>
                </CardContent>
              </Card>
              {duplicate && (
                <PossibleDuplicate
                  message={duplicate}
                  phone={form.phone}
                  disabled={pending}
                  onSelect={(contact) => void selectExisting(contact)}
                  onContinue={() => void save(true)}
                />
              )}
              {error && (
                <p
                  role="alert"
                  className="border-border bg-card rounded-2xl border p-4 text-sm"
                >
                  {error}
                </p>
              )}
              <footer className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-3xl p-3">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => router.push("/dashboard/patients")}
                >
                  Volver
                </Button>
                <Button type="submit" disabled={pending} aria-busy={pending}>
                  <Save className="size-4" />
                  {pending ? "Guardando…" : "Guardar paciente"}
                </Button>
              </footer>
            </form>
          )}
        </main>
      </OperationsShell>
    </DashboardWrapper>
  );
}
