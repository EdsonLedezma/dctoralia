"use client";

import { useEffect, useState } from "react";
import { uploadPresigned } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { api, type RouterOutputs } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { toast } from "sonner";
import {
  BriefcaseMedical,
  Camera,
  ExternalLink,
  MapPin,
  Pencil,
  Star,
} from "lucide-react";
import { ProductShell } from "~/components/shell/product-shell";
import { TermsSettingsCard } from "~/components/legal/terms-settings-card";
import { ProfessionalProfileCard } from "~/components/clinical/professional-profile-card";
import { GoogleCalendarCard } from "~/components/calendar/google-calendar-card";
import { MotionList } from "~/components/shared/motion-list";
import { unwrapTrpcResult } from "~/types/trpc-response";
import { avatarUrl } from "~/lib/avatar-url";

type DoctorProfile = Exclude<
  RouterOutputs["doctor"]["getMyProfile"]["result"],
  null
>;
type DoctorService = DoctorProfile["services"][number];
type DoctorReview = DoctorProfile["reviews"][number];

function coordinatesFromMapsUrl(value: string) {
  const direct = value.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (direct)
    return { latitude: Number(direct[1]), longitude: Number(direct[2]) };
  const pin = value.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (pin) return { latitude: Number(pin[1]), longitude: Number(pin[2]) };
  try {
    const query = new URL(value).searchParams.get("q");
    const pair = query?.match(/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/);
    if (pair) return { latitude: Number(pair[1]), longitude: Number(pair[2]) };
  } catch {
    return null;
  }
  return null;
}

export default function DoctorProfilePage() {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarProgress, setAvatarProgress] = useState(0);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const { data: session } = useSession();
  const homeHref = session?.user
    ? session.user.role === "DOCTOR"
      ? "/dashboard"
      : "/patient/dashboard"
    : "/";

  // Obtener perfil del doctor
  const {
    data: profileRes,
    isLoading: isLoadingProfile,
    isError: isProfileError,
    refetch: refetchProfile,
  } = api.doctor.getMyProfile.useQuery();
  const utils = api.useUtils();
  const profile = profileRes?.result;

  // Form state
  const [formData, setFormData] = useState({
    name: profile?.user?.name ?? "",
    email: profile?.user?.email ?? "",
    image: profile?.user?.image ?? "",
    specialty: profile?.specialty ?? "",
    license: profile?.license ?? "",
    about: profile?.about ?? "",
    experience: profile?.experience ?? 0,
    phone: profile?.phone ?? "",
    address: profile?.address ?? "",
    city: profile?.city ?? "",
    state: profile?.state ?? "",
    googleMapsUrl: profile?.googleMapsUrl ?? "",
    latitude: profile?.latitude ?? "",
    longitude: profile?.longitude ?? "",
  });

  useEffect(() => {
    if (!profile) return;
    setFormData({
      name: profile.user?.name ?? "",
      email: profile.user?.email ?? "",
      image: profile.user?.image ?? "",
      specialty: profile.specialty ?? "",
      license: profile.license ?? "",
      about: profile.about ?? "",
      experience: profile.experience ?? 0,
      phone: profile.phone ?? "",
      address: profile.address ?? "",
      city: profile.city ?? "",
      state: profile.state ?? "",
      googleMapsUrl: profile.googleMapsUrl ?? "",
      latitude: profile.latitude ?? "",
      longitude: profile.longitude ?? "",
    });
  }, [profile]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview(null);
      return;
    }
    const previewUrl = URL.createObjectURL(avatarFile);
    setAvatarPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [avatarFile]);

  // Update profile mutation
  const updateProfile = api.doctor.updateProfile.useMutation({
    onSuccess: (response) => {
      if (response.error) {
        toast.error(response.message);
        return;
      }
      toast.success("Perfil actualizado exitosamente");
      setIsEditing(false);
      // Refetch profile
      void utils.doctor.getMyProfile.invalidate();
      router.refresh();
    },
    onError: (error) => {
      toast.error(error.message ?? "Error al actualizar perfil");
    },
  });
  const updateAccount = api.auth.updateProfile.useMutation();

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]:
        name === "experience"
          ? parseInt(value, 10) || 0
          : name === "latitude" || name === "longitude"
            ? value === ""
              ? ""
              : Number(value)
            : value,
    }));
  };

  const handleMapsUrlBlur = () => {
    const coordinates = coordinatesFromMapsUrl(formData.googleMapsUrl);
    if (!coordinates) return;
    if (
      coordinates.latitude < 14 ||
      coordinates.latitude > 33.5 ||
      coordinates.longitude < -118 ||
      coordinates.longitude > -86
    ) {
      toast.error("La ubicación debe estar dentro de México.");
      return;
    }
    setFormData((current) => ({ ...current, ...coordinates }));
  };

  const handleAvatarSelected = (file: File | undefined) => {
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(
        file.type,
      )
    ) {
      toast.error("Elige una imagen JPG, PNG, WebP o AVIF.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("La foto debe pesar menos de 5 MB.");
      return;
    }
    setAvatarFile(file);
  };

  const handleSubmit = async () => {
    try {
      let nextImageUrl = formData.image.trim();
      if (avatarFile) {
        setIsUploadingAvatar(true);
        setAvatarProgress(0);
        const blob = await uploadPresigned(
          `avatars/doctors/${profile?.user?.id}/profile`,
          avatarFile,
          {
            access: "private",
            handleUploadUrl: "/api/avatar-upload",
            contentType: avatarFile.type,
            onUploadProgress: ({ percentage }) => setAvatarProgress(percentage),
          },
        );
        nextImageUrl = blob.pathname;
      }
      if (
        formData.name.trim() !== (profile?.user?.name ?? "") ||
        formData.email.trim().toLowerCase() !== (profile?.user?.email ?? "") ||
        nextImageUrl !== (profile?.user?.image ?? "")
      ) {
        unwrapTrpcResult(
          await updateAccount.mutateAsync({
            name: formData.name.trim(),
            email: formData.email.trim().toLowerCase(),
            ...(avatarFile || nextImageUrl !== (profile?.user?.image ?? "")
              ? { image: nextImageUrl || null }
              : {}),
          }),
        );
      }
      updateProfile.mutate({
        specialty: formData.specialty,
        license: formData.license.trim(),
        about: formData.about,
        experience: formData.experience,
        phone: formData.phone,
        address: formData.address.trim() || null,
        city: formData.city.trim() || null,
        state: formData.state.trim() || null,
        googleMapsUrl: formData.googleMapsUrl.trim() || null,
        latitude: formData.latitude === "" ? null : Number(formData.latitude),
        longitude:
          formData.longitude === "" ? null : Number(formData.longitude),
      });
      setFormData((current) => ({ ...current, image: nextImageUrl }));
      setAvatarFile(null);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo actualizar la cuenta",
      );
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleCancel = () => {
    setAvatarFile(null);
    setFormData({
      name: profile?.user?.name ?? "",
      email: profile?.user?.email ?? "",
      image: profile?.user?.image ?? "",
      specialty: profile?.specialty ?? "",
      license: profile?.license ?? "",
      about: profile?.about ?? "",
      experience: profile?.experience ?? 0,
      phone: profile?.phone ?? "",
      address: profile?.address ?? "",
      city: profile?.city ?? "",
      state: profile?.state ?? "",
      googleMapsUrl: profile?.googleMapsUrl ?? "",
      latitude: profile?.latitude ?? "",
      longitude: profile?.longitude ?? "",
    });
    setIsEditing(false);
  };

  if (isLoadingProfile) {
    return (
      <ProductShell role="DOCTOR">
        <main
          className="mx-auto max-w-5xl space-y-4 px-4 py-8 sm:px-8"
          aria-label="Cargando perfil"
        >
          <div className="material-card border-border bg-card h-32 animate-pulse rounded-2xl border motion-reduce:animate-none" />
          <div className="material-card border-border bg-card h-56 animate-pulse rounded-2xl border motion-reduce:animate-none" />
        </main>
      </ProductShell>
    );
  }

  if (!profile) {
    return (
      <ProductShell role="DOCTOR">
        <div className="container mx-auto py-8">
          <div className="text-center">
            <p className="text-gray-600">
              {isProfileError || profileRes?.error
                ? "No pudimos cargar tu perfil."
                : "No se encontró tu perfil."}
            </p>
            {isProfileError || profileRes?.error ? (
              <Button onClick={() => void refetchProfile()} className="mt-4">
                Reintentar
              </Button>
            ) : (
              <Button onClick={() => router.push(homeHref)} className="mt-4">
                Volver al inicio
              </Button>
            )}
          </div>
        </div>
      </ProductShell>
    );
  }

  const activeServices =
    profile.services?.filter((service) => service.isActive) ?? [];
  const reviews = profile.reviews?.slice(0, 5) ?? [];
  const hasChanges =
    !!avatarFile ||
    formData.name !== (profile.user?.name ?? "") ||
    formData.email !== (profile.user?.email ?? "") ||
    formData.image !== (profile.user?.image ?? "") ||
    formData.specialty !== (profile.specialty ?? "") ||
    formData.license !== (profile.license ?? "") ||
    formData.about !== (profile.about ?? "") ||
    formData.experience !== (profile.experience ?? 0) ||
    formData.phone !== (profile.phone ?? "") ||
    formData.address !== (profile.address ?? "") ||
    formData.city !== (profile.city ?? "") ||
    formData.state !== (profile.state ?? "") ||
    formData.googleMapsUrl !== (profile.googleMapsUrl ?? "") ||
    formData.latitude !== (profile.latitude ?? "") ||
    formData.longitude !== (profile.longitude ?? "");

  return (
    <ProductShell role="DOCTOR">
      <div className="bg-background min-h-screen px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-5xl space-y-8">
          <MotionList>
            <Card className="border-border bg-card shadow-none">
              <CardContent className="p-5 sm:p-6">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-4">
                    <div className="bg-secondary text-foreground relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-medium">
                      {(avatarPreview ?? formData.image) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={
                            avatarPreview ??
                            avatarUrl(formData.image, profile.userId)
                          }
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        (profile.user?.name?.slice(0, 2) ?? "DR").toUpperCase()
                      )}
                      {isEditing && (
                        <label
                          htmlFor="doctorAvatarUpload"
                          title="Cambiar foto de perfil"
                          className="bg-card text-foreground absolute right-0 bottom-0 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full shadow-sm transition-transform hover:scale-105"
                        >
                          <Camera aria-hidden="true" className="h-3.5 w-3.5" />
                          <span className="sr-only">
                            Cambiar foto de perfil
                          </span>
                        </label>
                      )}
                    </div>
                    {isEditing && (
                      <input
                        id="doctorAvatarUpload"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        className="sr-only"
                        onChange={(event) => {
                          handleAvatarSelected(event.currentTarget.files?.[0]);
                          event.currentTarget.value = "";
                        }}
                      />
                    )}
                    <div>
                      <p className="text-muted-foreground text-xs font-medium tracking-[0.08em] uppercase">
                        Perfil profesional
                      </p>
                      <h1 className="mt-1 text-2xl font-semibold tracking-tight">
                        {profile.user?.name ?? "Doctor"}
                      </h1>
                      <p className="text-muted-foreground mt-1 text-sm">
                        {profile.specialty || "Especialidad no registrada"}
                      </p>
                      <div className="text-muted-foreground mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs">
                        <span>
                          {profile.experience ?? 0} años de experiencia
                        </span>
                        <span>{profile.phone || "Teléfono no registrado"}</span>
                        <span className="font-mono">
                          Lic. {profile.license || "—"}
                        </span>
                      </div>
                      {(profile.city || profile.state || profile.address) && (
                        <p className="text-muted-foreground mt-3 flex items-center gap-1.5 text-xs">
                          <MapPin className="text-muted-foreground size-3.5 shrink-0" />
                          {[profile.address, profile.city, profile.state]
                            .filter(Boolean)
                            .join(", ")}
                          {profile.googleMapsUrl && (
                            <a
                              href={profile.googleMapsUrl}
                              target="_blank"
                              rel="noreferrer"
                              aria-label="Abrir ubicación en Google Maps"
                              className="hover:bg-muted ml-1 inline-flex size-7 items-center justify-center rounded-md transition-colors"
                            >
                              <ExternalLink className="size-3.5" />
                            </a>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                  {!isEditing && (
                    <Button
                      onClick={() => setIsEditing(true)}
                      variant="outline"
                      className="w-full sm:w-auto"
                    >
                      <Pencil className="mr-2 h-3.5 w-3.5" />
                      Editar
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </MotionList>

          <div className="border-border bg-card border-y px-4 py-4 sm:px-5">
            <dl className="grid grid-cols-3 gap-4 sm:gap-8">
              <div>
                <dt className="text-muted-foreground text-xs font-medium tracking-[0.08em] uppercase">
                  Citas
                </dt>
                <dd className="mt-1 text-sm font-medium">
                  {profile.appointments?.length ?? 0}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs font-medium tracking-[0.08em] uppercase">
                  Reseñas
                </dt>
                <dd className="mt-1 text-sm font-medium">
                  {profile.totalReviews ?? 0}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs font-medium tracking-[0.08em] uppercase">
                  Calificación
                </dt>
                <dd className="mt-1 flex items-center gap-1 text-sm font-medium">
                  <Star className="text-foreground h-3.5 w-3.5 fill-current" />
                  {profile.rating?.toFixed(1) ?? "—"}
                </dd>
              </div>
            </dl>
          </div>

          {isEditing ? (
            <Card className="border-border bg-card shadow-none">
              <CardHeader className="border-border border-b px-5 py-4 sm:px-6">
                <CardTitle className="text-base">Editar perfil</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
                <div className="sm:col-span-2">
                  <label
                    className="text-muted-foreground mb-2 block text-xs font-medium"
                    htmlFor="doctorAvatarUpload"
                  >
                    Foto de perfil
                  </label>
                  <p className="text-muted-foreground text-xs">
                    JPG, PNG, WebP o AVIF · máximo 5 MB. Usa el icono de la foto
                    para elegir una imagen.
                  </p>
                  {formData.image && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mt-2"
                      onClick={() => {
                        setAvatarFile(null);
                        setFormData((current) => ({ ...current, image: "" }));
                      }}
                    >
                      Quitar foto
                    </Button>
                  )}
                  {isUploadingAvatar && (
                    <p
                      className="text-muted-foreground mt-2 text-xs"
                      aria-live="polite"
                    >
                      Subiendo foto… {Math.round(avatarProgress)}%
                    </p>
                  )}
                </div>
                <div>
                  <label
                    className="text-muted-foreground mb-2 block text-xs font-medium"
                    htmlFor="name"
                  >
                    Nombre completo
                  </label>
                  <Input
                    id="name"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="Tu nombre"
                  />
                </div>
                <div>
                  <label
                    className="text-muted-foreground mb-2 block text-xs font-medium"
                    htmlFor="email"
                  >
                    Correo electrónico
                  </label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="tu@correo.com"
                  />
                </div>
                <div>
                  <label
                    className="text-muted-foreground mb-2 block text-xs font-medium"
                    htmlFor="specialty"
                  >
                    Especialidad
                  </label>
                  <Input
                    id="specialty"
                    name="specialty"
                    value={formData.specialty}
                    onChange={handleChange}
                    placeholder="Cardiología"
                  />
                </div>
                <div>
                  <label
                    className="text-muted-foreground mb-2 block text-xs font-medium"
                    htmlFor="phone"
                  >
                    Teléfono
                  </label>
                  <Input
                    id="phone"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    placeholder="+52 555-000-0000"
                  />
                </div>
                <div>
                  <label
                    className="text-muted-foreground mb-2 block text-xs font-medium"
                    htmlFor="license"
                  >
                    Cédula profesional
                  </label>
                  <Input
                    id="license"
                    name="license"
                    value={formData.license}
                    onChange={handleChange}
                    placeholder="Número de cédula"
                  />
                </div>
                <div>
                  <label
                    className="text-muted-foreground mb-2 block text-xs font-medium"
                    htmlFor="experience"
                  >
                    Años de experiencia
                  </label>
                  <Input
                    id="experience"
                    type="number"
                    name="experience"
                    value={formData.experience}
                    onChange={handleChange}
                    min="0"
                  />
                </div>
                <div className="sm:col-span-2">
                  <div className="border-border mb-3 border-t pt-5">
                    <h3 className="text-foreground text-sm font-medium">
                      Ubicación de consulta
                    </h3>
                    <p className="text-muted-foreground mt-1 text-xs leading-5">
                      Los pacientes podrán encontrarte por ciudad. Agrega
                      coordenadas para mostrar un punto exacto en el mapa de
                      México.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        className="text-muted-foreground mb-2 block text-xs font-medium"
                        htmlFor="address"
                      >
                        Dirección del consultorio
                      </label>
                      <Input
                        id="address"
                        name="address"
                        value={formData.address}
                        onChange={handleChange}
                        placeholder="Calle, número y colonia"
                        autoComplete="street-address"
                      />
                    </div>
                    <div>
                      <label
                        className="text-muted-foreground mb-2 block text-xs font-medium"
                        htmlFor="city"
                      >
                        Ciudad
                      </label>
                      <Input
                        id="city"
                        name="city"
                        value={formData.city}
                        onChange={handleChange}
                        placeholder="Ciudad de México"
                        autoComplete="address-level2"
                      />
                    </div>
                    <div>
                      <label
                        className="text-muted-foreground mb-2 block text-xs font-medium"
                        htmlFor="state"
                      >
                        Estado
                      </label>
                      <Input
                        id="state"
                        name="state"
                        value={formData.state}
                        onChange={handleChange}
                        placeholder="Ciudad de México"
                        autoComplete="address-level1"
                      />
                    </div>
                    <div>
                      <label
                        className="text-muted-foreground mb-2 block text-xs font-medium"
                        htmlFor="googleMapsUrl"
                      >
                        Enlace de Google Maps
                      </label>
                      <Input
                        id="googleMapsUrl"
                        name="googleMapsUrl"
                        type="url"
                        value={formData.googleMapsUrl}
                        onChange={handleChange}
                        onBlur={handleMapsUrlBlur}
                        placeholder="https://maps.google.com/..."
                      />
                      <p className="text-muted-foreground mt-1 text-xs">
                        Si el enlace incluye coordenadas, las completamos
                        automáticamente.
                      </p>
                    </div>
                    <div>
                      <label
                        className="text-muted-foreground mb-2 block text-xs font-medium"
                        htmlFor="latitude"
                      >
                        Latitud
                      </label>
                      <Input
                        id="latitude"
                        name="latitude"
                        type="number"
                        step="any"
                        min="14"
                        max="33.5"
                        value={formData.latitude}
                        onChange={handleChange}
                        placeholder="19.4326"
                        inputMode="decimal"
                      />
                    </div>
                    <div>
                      <label
                        className="text-muted-foreground mb-2 block text-xs font-medium"
                        htmlFor="longitude"
                      >
                        Longitud
                      </label>
                      <Input
                        id="longitude"
                        name="longitude"
                        type="number"
                        step="any"
                        min="-118"
                        max="-86"
                        value={formData.longitude}
                        onChange={handleChange}
                        placeholder="-99.1332"
                        inputMode="decimal"
                      />
                    </div>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label
                    className="text-muted-foreground mb-2 block text-xs font-medium"
                    htmlFor="about"
                  >
                    Acerca de mí
                  </label>
                  <Textarea
                    id="about"
                    name="about"
                    value={formData.about}
                    onChange={handleChange}
                    placeholder="Describe tu enfoque de atención..."
                    rows={4}
                    maxLength={1000}
                  />
                  <p className="text-muted-foreground mt-1 text-xs">
                    {formData.about.length}/1000
                  </p>
                </div>
                <div className="flex gap-2 sm:col-span-2 sm:justify-end">
                  <Button
                    onClick={handleCancel}
                    variant="outline"
                    disabled={
                      updateProfile.isPending ||
                      updateAccount.isPending ||
                      isUploadingAvatar
                    }
                  >
                    Cancelar
                  </Button>
                  <Button
                    onClick={handleSubmit}
                    disabled={
                      !hasChanges ||
                      updateProfile.isPending ||
                      updateAccount.isPending ||
                      isUploadingAvatar
                    }
                    aria-live="polite"
                  >
                    {updateProfile.isPending ||
                    updateAccount.isPending ||
                    isUploadingAvatar
                      ? isUploadingAvatar
                        ? `Subiendo ${Math.round(avatarProgress)}%…`
                        : "Guardando…"
                      : hasChanges
                        ? "Guardar cambios"
                        : "Sin cambios"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-8 lg:grid-cols-[1fr_1fr]">
              <section>
                <div className="mb-3 flex items-center justify-between gap-2 text-sm font-medium">
                  <span className="flex items-center gap-2">
                    <BriefcaseMedical className="text-muted-foreground h-4 w-4" />
                    Servicios
                  </span>
                  <Link
                    href="/dashboard/services"
                    className="text-muted-foreground hover:bg-muted hover:text-foreground min-h-9 rounded-md px-2 py-2 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070f3]"
                  >
                    Administrar servicios
                  </Link>
                </div>
                <MotionList className="border-border bg-card divide-y divide-[#ebebeb] border-y">
                  {activeServices.length > 0 ? (
                    activeServices.map((service: DoctorService) => (
                      <div
                        key={service.id}
                        className="hover:bg-background flex items-start justify-between gap-4 px-4 py-4 transition-colors duration-150"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{service.name}</p>
                          <p className="text-muted-foreground mt-1 text-xs">
                            {service.description || `${service.duration} min`}
                          </p>
                        </div>
                        <span className="text-muted-foreground shrink-0 text-xs">
                          {service.price > 0
                            ? `$${service.price}`
                            : "Consultar"}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-muted-foreground px-4 py-5 text-sm">
                      Aún no hay servicios activos.
                    </p>
                  )}
                </MotionList>
              </section>

              <section>
                <div className="mb-3 flex items-center gap-2 text-sm font-medium">
                  <Star className="text-muted-foreground h-4 w-4" />
                  Reseñas recientes
                </div>
                <MotionList className="border-border bg-card divide-y divide-[#ebebeb] border-y">
                  {reviews.length > 0 ? (
                    reviews.map((review: DoctorReview) => (
                      <div
                        key={review.id}
                        className="hover:bg-background px-4 py-4 transition-colors duration-150"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm font-medium">
                            {review.patient?.user?.name ?? "Paciente"}
                          </p>
                          <span className="text-muted-foreground flex items-center gap-1 text-xs">
                            <Star className="h-3 w-3 fill-current" />{" "}
                            {review.rating}
                          </span>
                        </div>
                        {review.comment && (
                          <p className="text-muted-foreground mt-2 text-sm leading-6">
                            {review.comment}
                          </p>
                        )}
                        <p className="text-muted-foreground mt-2 text-xs">
                          {new Date(review.createdAt).toLocaleDateString(
                            "es-MX",
                          )}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="text-muted-foreground px-4 py-5 text-sm">
                      Aún no hay reseñas.
                    </p>
                  )}
                </MotionList>
              </section>
            </div>
          )}

          {!isEditing && profile.about && (
            <section className="border-border border-t pt-6">
              <p className="text-muted-foreground mb-2 text-xs font-medium tracking-[0.08em] uppercase">
                Acerca de mí
              </p>
              <p className="text-muted-foreground max-w-3xl text-sm leading-6">
                {profile.about}
              </p>
            </section>
          )}

          {!isEditing && <ProfessionalProfileCard />}
          {!isEditing && <GoogleCalendarCard />}
          {!isEditing && <TermsSettingsCard />}
        </div>
      </div>
    </ProductShell>
  );
}
