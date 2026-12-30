"use client";

import { useState, type ChangeEvent } from "react";
import Link from "next/link";
import { uploadPresigned } from "@vercel/blob/client";
import { Camera, ChevronRight, HeartPulse, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { TermsSettingsCard } from "~/components/legal/terms-settings-card";
import { ProductShell } from "~/components/shell/product-shell";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { avatarUrl } from "~/lib/avatar-url";
import { api, type RouterInputs, type RouterOutputs } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";
import { EditRow, EditSheet } from "../_components/edit-sheet";
import { LoadProblem, PatientPage } from "../_components/patient-page";
import { MessagePreferences } from "../_components/message-preferences";

type Profile = NonNullable<RouterOutputs["auth"]["getProfile"]["result"]>;
type Update = RouterInputs["auth"]["updateProfile"];

const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const genders: Record<string, string> = {
  femenino: "Femenino",
  masculino: "Masculino",
  otro: "Otro",
};
const dayValue = (value: Date | null | undefined) =>
  value?.toISOString().slice(0, 10) ?? "";
const birthLabel = (value: Date) => {
  const today = new Date();
  const age =
    today.getFullYear() -
    value.getUTCFullYear() -
    Number(
      today.getMonth() < value.getUTCMonth() ||
        (today.getMonth() === value.getUTCMonth() &&
          today.getDate() < value.getUTCDate()),
    );
  const date = new Intl.DateTimeFormat("es-MX", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(value);
  return `${date} · ${age} ${age === 1 ? "año" : "años"}`;
};

export default function PatientProfilePage() {
  const query = api.auth.getProfile.useQuery();
  const profile = query.data?.result;
  return (
    <ProductShell role="PATIENT">
      <PatientPage title="Mi perfil">
        {query.isLoading ? (
          <div role="status" className="space-y-4">
            <span className="sr-only">Cargando tu perfil…</span>
            <Skeleton className="h-20 rounded-3xl" />
            <Skeleton className="h-96 rounded-3xl" />
          </div>
        ) : !profile?.patient ? (
          <LoadProblem
            action={
              <Button variant="outline" onClick={() => void query.refetch()}>
                Reintentar
              </Button>
            }
          >
            No pudimos cargar tu perfil.
          </LoadProblem>
        ) : (
          <ProfileContent profile={profile} />
        )}
      </PatientPage>
    </ProductShell>
  );
}

function ProfileContent({ profile }: { profile: Profile }) {
  const [editor, setEditor] = useState<"personal" | "contact" | null>(null);
  const patient = profile.patient;
  const gender = patient?.gender;
  return (
    <>
      <ProfilePhoto profile={profile} />
      <Card className="divide-border gap-0 divide-y rounded-3xl p-0">
        <EditRow
          label="Nombre"
          empty="No registrado"
          onEdit={() => setEditor("personal")}
        >
          {profile.name}
        </EditRow>
        <EditRow
          label="Fecha de nacimiento"
          empty="No registrada"
          onEdit={() => setEditor("personal")}
        >
          {patient?.birthDate && birthLabel(patient.birthDate)}
        </EditRow>
        <EditRow
          label="Género"
          empty="No registrado"
          onEdit={() => setEditor("personal")}
        >
          {gender && (genders[gender] ?? gender)}
        </EditRow>
        <EditRow
          label="Dirección"
          empty="No registrada"
          onEdit={() => setEditor("personal")}
        >
          {patient?.address}
        </EditRow>
      </Card>
      <Card className="divide-border gap-0 divide-y rounded-3xl p-0">
        <EditRow
          label="Correo para entrar"
          empty="No registrado"
          onEdit={() => setEditor("contact")}
        >
          {profile.email}
        </EditRow>
        <EditRow
          label="Teléfono"
          empty="No registrado"
          onEdit={() => setEditor("contact")}
        >
          {patient?.phone}
        </EditRow>
      </Card>
      <Card className="gap-0 rounded-3xl p-0">
        <Link
          href="/patient/medical-history"
          className="active:bg-accent focus-visible:ring-ring flex min-h-16 items-center gap-3 rounded-3xl px-4 py-3 transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset sm:px-5"
        >
          <HeartPulse
            className="text-muted-foreground size-5 shrink-0"
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Perfil médico</span>
            <span className="text-muted-foreground block text-xs leading-5">
              Alergias, medicamentos, sangre, emergencia y seguro
            </span>
          </span>
          <ChevronRight
            className="text-muted-foreground size-4 shrink-0"
            aria-hidden="true"
          />
        </Link>
      </Card>
      <MessagePreferences />
      <TermsSettingsCard />
      {editor && (
        <ProfileEditor
          key={editor}
          editor={editor}
          profile={profile}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  );
}

function ProfilePhoto({ profile }: { profile: Profile }) {
  const utils = api.useUtils();
  const update = api.auth.updateProfile.useMutation();
  const [progress, setProgress] = useState<number | null>(null);
  const busy = progress !== null || update.isPending;

  async function save(image: string | null, message: string) {
    unwrapTrpcResult(await update.mutateAsync({ image }));
    await utils.auth.getProfile.invalidate();
    toast.success(message);
  }
  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!imageTypes.includes(file.type)) {
      toast.error("Elige una imagen JPG, PNG, WebP o AVIF.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("La foto debe pesar menos de 5 MB.");
      return;
    }
    setProgress(0);
    try {
      const blob = await uploadPresigned(
        `avatars/patients/${profile.id}/profile`,
        file,
        {
          access: "private",
          handleUploadUrl: "/api/avatar-upload",
          contentType: file.type,
          onUploadProgress: ({ percentage }) => setProgress(percentage),
        },
      );
      await save(blob.pathname, "Foto actualizada");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo subir la foto.",
      );
    } finally {
      setProgress(null);
    }
  }
  const initials = (profile.name ?? "")
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0] ?? "")
    .join("")
    .toUpperCase();
  return (
    <div className="flex items-center gap-4">
      <Avatar className="border-border size-16 border">
        <AvatarImage src={avatarUrl(profile.image, profile.id)} alt="" />
        <AvatarFallback className="text-muted-foreground text-lg font-medium">
          {initials || "P"}
        </AvatarFallback>
      </Avatar>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" aria-disabled={busy}>
          <label
            htmlFor="avatar-upload"
            className="focus-within:ring-ring focus-within:ring-2"
          >
            {busy ? (
              <LoaderCircle className="animate-spin motion-reduce:animate-none" />
            ) : (
              <Camera />
            )}
            <span aria-live="polite">
              {progress === null
                ? profile.image
                  ? "Cambiar foto"
                  : "Agregar foto"
                : `Subiendo ${Math.round(progress)}%`}
            </span>
            <input
              id="avatar-upload"
              type="file"
              accept={imageTypes.join(",")}
              className="sr-only"
              disabled={busy}
              onChange={(event) => void choose(event)}
            />
          </label>
        </Button>
        {profile.image && !busy && (
          <Button
            variant="ghost"
            onClick={() =>
              void save(null, "Foto eliminada").catch((error: unknown) =>
                toast.error(
                  error instanceof Error
                    ? error.message
                    : "No se pudo quitar la foto.",
                ),
              )
            }
          >
            Quitar
          </Button>
        )}
      </div>
    </div>
  );
}

function ProfileEditor({
  editor,
  profile,
  onClose,
}: {
  editor: "personal" | "contact";
  profile: Profile;
  onClose: () => void;
}) {
  const utils = api.useUtils();
  const update = api.auth.updateProfile.useMutation();
  const patient = profile.patient;
  const saved = {
    name: profile.name ?? "",
    birthDate: dayValue(patient?.birthDate),
    gender: patient?.gender ?? "",
    address: patient?.address ?? "",
    email: profile.email ?? "",
    phone: patient?.phone ?? "",
  };
  const [draft, setDraft] = useState(saved);
  const [errors, setErrors] = useState<Partial<typeof saved>>({});
  const [error, setError] = useState("");
  const changed = (key: keyof typeof saved) => draft[key] !== saved[key];
  const field = (key: keyof typeof saved) => ({
    id: `profile-${key}`,
    value: draft[key],
    disabled: update.isPending,
    "aria-invalid": Boolean(errors[key]),
    "aria-describedby": errors[key] ? `profile-${key}-error` : undefined,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      setDraft((current) => ({ ...current, [key]: event.target.value }));
      setErrors((current) => ({ ...current, [key]: undefined }));
    },
  });
  const message = (key: keyof typeof saved) =>
    errors[key] && (
      <p id={`profile-${key}-error`} className="text-sm font-medium">
        {errors[key]}
      </p>
    );

  async function save() {
    const problems: Partial<typeof saved> = {};
    if (editor === "personal" && draft.name.trim().length < 2)
      problems.name = "Escribe tu nombre completo.";
    if (editor === "contact") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim()))
        problems.email = "Escribe un correo válido.";
      if (draft.phone.replace(/\D/g, "").length < 10)
        problems.phone = "Escribe los 10 dígitos de tu teléfono.";
    }
    setErrors(problems);
    setError("");
    const first = Object.keys(problems)[0];
    if (first) {
      document.getElementById(`profile-${first}`)?.focus();
      return;
    }
    // Only what changed travels, so an old value never overwrites a new one.
    const input: Update = {
      ...(changed("name") && { name: draft.name.trim() }),
      ...(changed("birthDate") && {
        birthDate: draft.birthDate
          ? new Date(`${draft.birthDate}T12:00:00.000Z`)
          : null,
      }),
      ...(changed("gender") && { gender: draft.gender || null }),
      ...(changed("address") && { address: draft.address.trim() }),
      ...(changed("email") && { email: draft.email.trim().toLowerCase() }),
      ...(changed("phone") && { phone: draft.phone.trim() }),
    };
    try {
      unwrapTrpcResult(await update.mutateAsync(input));
      await utils.auth.getProfile.invalidate();
      toast.success("Datos guardados");
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo guardar. Reintenta.",
      );
    }
  }

  return (
    <EditSheet
      open
      title={editor === "personal" ? "Datos personales" : "Correo y teléfono"}
      description={
        editor === "contact" ? "Con este correo entras a tu cuenta." : undefined
      }
      dirty={(Object.keys(saved) as (keyof typeof saved)[]).some(changed)}
      saving={update.isPending}
      error={error}
      onSave={() => void save()}
      onClose={onClose}
    >
      {editor === "personal" ? (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="profile-name">Nombre completo</Label>
            <Input
              {...field("name")}
              autoComplete="name"
              autoCapitalize="words"
            />
            {message("name")}
          </div>
          <div className="grid gap-4 min-[360px]:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="profile-birthDate">Nacimiento</Label>
              <Input
                {...field("birthDate")}
                type="date"
                autoComplete="bday"
                min="1900-01-01"
                max={new Date().toISOString().slice(0, 10)}
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="profile-gender">Género</Label>
              <Select
                value={draft.gender}
                disabled={update.isPending}
                onValueChange={(value) =>
                  setDraft((current) => ({ ...current, gender: value }))
                }
              >
                <SelectTrigger id="profile-gender" className="h-11 w-full">
                  <SelectValue placeholder="Elige" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(genders).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="profile-address">Dirección</Label>
            <Input {...field("address")} autoComplete="street-address" />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="profile-email">Correo</Label>
            <Input
              {...field("email")}
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
            />
            {message("email")}
          </div>
          <div className="space-y-2">
            <Label htmlFor="profile-phone">Teléfono</Label>
            <Input {...field("phone")} type="tel" autoComplete="tel" />
            {message("phone")}
          </div>
        </div>
      )}
    </EditSheet>
  );
}
