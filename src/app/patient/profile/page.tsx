"use client";

import { useState, useEffect } from "react";
import { uploadPresigned } from "@vercel/blob/client";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import {
  Edit,
  Save,
  X,
  Camera,
  Loader2,
  Phone,
  Mail,
  Heart,
  Shield,
  MessageCircle,
  MessageSquareText,
} from "lucide-react";
import { api, type RouterInputs } from "~/trpc/react";
import { toast } from "sonner";
import { ProductShell } from "~/components/shell/product-shell";
import { TermsSettingsCard } from "~/components/legal/terms-settings-card";
import { MotionList } from "~/components/shared/motion-list";
import { unwrapTrpcResult } from "~/types/trpc-response";
import { avatarUrl } from "~/lib/avatar-url";

type BloodType = NonNullable<
  RouterInputs["patients"]["upsertMedicalHistory"]["bloodType"]
>;

const bloodTypeLabels: Record<BloodType, string> = {
  A_POS: "A+",
  A_NEG: "A−",
  B_POS: "B+",
  B_NEG: "B−",
  AB_POS: "AB+",
  AB_NEG: "AB−",
  O_POS: "O+",
  O_NEG: "O−",
};

type ProfileFormData = {
  firstName: string;
  lastName: string;
  email: string;
  imageUrl: string;
  phone: string;
  birthDate: string;
  gender: string;
  address: string;
  bloodType: BloodType | "";
  height: string;
  weight: string;
  emergencyContact: string;
  emergencyPhone: string;
  emergencyRelation: string;
  medicalHistory: string;
  allergies: string;
  currentMedications: string;
  insuranceProvider: string;
  insuranceNumber: string;
};

export default function PatientProfilePage() {
  const [isEditing, setIsEditing] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarProgress, setAvatarProgress] = useState(0);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  const {
    data: profileRes,
    isLoading: isProfileLoading,
    isError: isProfileError,
    refetch,
  } = api.auth.getProfile.useQuery();
  const profile = profileRes?.result ?? null;
  const patient = profile?.patient;
  const user = profile;

  const {
    data: medicalHistoryRes,
    isLoading: isHistoryLoading,
    isError: isHistoryError,
  } = api.patients.getMedicalHistory.useQuery(
    { patientId: patient?.id ?? "" },
    { enabled: !!patient?.id },
  );
  const medicalHistory = medicalHistoryRes?.result;
  const profileLoadFailed = isProfileError || !!profileRes?.error;
  const historyLoadFailed = isHistoryError || !!medicalHistoryRes?.error;

  const upsertMedicalHistory = api.patients.upsertMedicalHistory.useMutation();
  const updateAccount = api.auth.updateProfile.useMutation();
  const {
    data: reminderPreferencesRes,
    isLoading: isReminderPreferencesLoading,
    isError: isReminderPreferencesError,
    refetch: refetchReminderPreferences,
  } = api.patients.listMessageReminderPreferences.useQuery();
  const reminderPreferences = reminderPreferencesRes?.result ?? [];
  const setReminderPreference =
    api.patients.setMessageReminderPreference.useMutation();

  const handleReminderPreference = async (
    clinicId: string,
    channel: "SMS" | "WHATSAPP",
    purpose: "APPOINTMENT_REMINDER" | "FOLLOW_UP_REMINDER" | "WAITLIST_OFFER",
    enabled: boolean,
  ) => {
    try {
      unwrapTrpcResult(
        await setReminderPreference.mutateAsync({
          clinicId,
          channel,
          purpose,
          enabled,
        }),
      );
      await refetchReminderPreferences();
      toast.success(enabled ? "Avisos activados" : "Avisos desactivados");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo guardar la preferencia",
      );
    }
  };

  const [profileData, setProfileData] = useState<ProfileFormData>({
    firstName: user?.name?.split(" ")[0] ?? "",
    lastName: user?.name?.split(" ").slice(1).join(" ") ?? "",
    email: user?.email ?? "",
    imageUrl: user?.image ?? "",
    phone: patient?.phone ?? "",
    birthDate: patient?.birthDate?.toISOString().split("T")[0] ?? "",
    gender: patient?.gender ?? "",
    address: patient?.address ?? "",
    bloodType: medicalHistory?.bloodType ?? "",
    height: "",
    weight: "",
    emergencyContact: "",
    emergencyPhone: "",
    emergencyRelation: "",
    medicalHistory: medicalHistory?.notes ?? "",
    allergies: medicalHistory?.allergies?.join(", ") ?? "",
    currentMedications: medicalHistory?.medications?.join(", ") ?? "",
    insuranceProvider: "",
    insuranceNumber: "",
  });

  useEffect(() => {
    if (patient && user && medicalHistoryRes !== undefined && !isEditing) {
      setProfileData({
        firstName: user.name?.split(" ")[0] ?? "",
        lastName: user.name?.split(" ").slice(1).join(" ") ?? "",
        email: user.email ?? "",
        imageUrl: user.image ?? "",
        phone: patient.phone ?? "",
        birthDate: patient.birthDate?.toISOString().split("T")[0] ?? "",
        gender: patient.gender ?? "",
        address: patient.address ?? "",
        bloodType: medicalHistory?.bloodType ?? "",
        height: medicalHistory?.height ?? "",
        weight: medicalHistory?.weight ?? "",
        emergencyContact: medicalHistory?.emergencyName ?? "",
        emergencyPhone: medicalHistory?.emergencyPhone ?? "",
        emergencyRelation: medicalHistory?.emergencyRelation ?? "",
        medicalHistory: medicalHistory?.notes ?? "",
        allergies: medicalHistory?.allergies?.join(", ") ?? "",
        currentMedications: medicalHistory?.medications?.join(", ") ?? "",
        insuranceProvider: medicalHistory?.insuranceProvider ?? "",
        insuranceNumber: medicalHistory?.insuranceNumber ?? "",
      });
    }
  }, [patient, user, medicalHistory, medicalHistoryRes, isEditing]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview(null);
      return;
    }
    const previewUrl = URL.createObjectURL(avatarFile);
    setAvatarPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [avatarFile]);

  const handleAvatarSelected = (file: File | undefined) => {
    if (!file) return;
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif",
    ];
    if (!allowedTypes.includes(file.type)) {
      toast.error("Elige una imagen JPG, PNG, WebP o AVIF.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("La foto debe pesar menos de 5 MB.");
      return;
    }
    setAvatarFile(file);
    setHasChanges(true);
  };

  const handleInputChange = (field: string, value: string) => {
    setHasChanges(true);
    setProfileData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = async () => {
    if (
      !patient?.id ||
      !user?.id ||
      updateAccount.isPending ||
      upsertMedicalHistory.isPending ||
      isUploadingAvatar
    )
      return;

    if (`${profileData.firstName} ${profileData.lastName}`.trim().length < 2) {
      toast.error("Escribe tu nombre completo.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileData.email.trim())) {
      toast.error("Revisa el correo electrónico.");
      return;
    }
    if (profileData.phone.replace(/\D/g, "").length < 10) {
      toast.error("El teléfono debe tener al menos 10 dígitos.");
      return;
    }
    try {
      let nextImageUrl = profileData.imageUrl.trim();
      if (avatarFile) {
        setIsUploadingAvatar(true);
        setAvatarProgress(0);
        const blob = await uploadPresigned(
          `avatars/patients/${user.id}/profile`,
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

      const nextName =
        `${profileData.firstName} ${profileData.lastName}`.trim();
      unwrapTrpcResult(
        await updateAccount.mutateAsync({
          name: nextName,
          email: profileData.email.trim().toLowerCase(),
          ...(avatarFile ? { image: nextImageUrl || null } : {}),
          phone: profileData.phone,
          birthDate: profileData.birthDate
            ? new Date(`${profileData.birthDate}T12:00:00`)
            : null,
          gender: profileData.gender || null,
          address: profileData.address,
        }),
      );

      // Actualizar historial médico
      const medicalHistoryInput: RouterInputs["patients"]["upsertMedicalHistory"] =
        {
          patientId: patient.id,
          ...(profileData.bloodType
            ? { bloodType: profileData.bloodType }
            : { bloodType: null }),
          height: profileData.height,
          weight: profileData.weight,
          emergencyName: profileData.emergencyContact,
          emergencyPhone: profileData.emergencyPhone,
          emergencyRelation: profileData.emergencyRelation,
          insuranceProvider: profileData.insuranceProvider,
          insuranceNumber: profileData.insuranceNumber,
          allergies: profileData.allergies
            .split(",")
            .map((a) => a.trim())
            .filter(Boolean),
          medications: profileData.currentMedications
            .split(",")
            .map((m) => m.trim())
            .filter(Boolean),
          chronicDiseases: medicalHistory?.chronicDiseases ?? [],
          surgeries: medicalHistory?.surgeries ?? [],
          immunizations: medicalHistory?.immunizations ?? [],
          notes: profileData.medicalHistory,
        };

      unwrapTrpcResult(
        await upsertMedicalHistory.mutateAsync(medicalHistoryInput),
      );

      await refetch();
      setProfileData((current) => ({ ...current, imageUrl: nextImageUrl }));
      setAvatarFile(null);
      toast.success("Perfil actualizado correctamente");
      setHasChanges(false);
      setIsEditing(false);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Error al actualizar el perfil",
      );
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const calculateAge = (birthDate: string) => {
    if (!birthDate) return null;
    const today = new Date();
    const birth = new Date(birthDate);
    if (Number.isNaN(birth.getTime())) return null;
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();
    if (
      monthDiff < 0 ||
      (monthDiff === 0 && today.getDate() < birth.getDate())
    ) {
      age--;
    }
    return age;
  };

  const calculateBMI = (weight: string, height: string) => {
    const w = Number.parseFloat(weight);
    const h = Number.parseFloat(height) / 100; // convertir cm a metros
    if (w > 0 && h > 0) {
      return (w / (h * h)).toFixed(1);
    }
    return "—";
  };

  const formatDate = (value: string) => {
    if (!value) return "No registrada";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "No registrada"
      : date.toLocaleDateString("es-MX", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
  };

  const initials =
    `${profileData.firstName[0] ?? ""}${profileData.lastName[0] ?? ""}`.toUpperCase();
  const age = calculateAge(profileData.birthDate);

  if (isProfileLoading || (!!patient?.id && isHistoryLoading)) {
    return (
      <ProductShell role="PATIENT">
        <main
          className="mx-auto max-w-5xl space-y-4 px-4 py-8 sm:px-8"
          aria-label="Cargando perfil"
        >
          <div className="material-card border-border bg-card h-32 animate-pulse rounded-2xl border motion-reduce:animate-none" />
          <div className="material-card border-border bg-card h-56 animate-pulse rounded-2xl border motion-reduce:animate-none" />
          <div className="material-card border-border bg-card h-48 animate-pulse rounded-2xl border motion-reduce:animate-none" />
        </main>
      </ProductShell>
    );
  }

  if (profileLoadFailed || !profile || !patient || historyLoadFailed) {
    return (
      <ProductShell role="PATIENT">
        <main className="mx-auto max-w-3xl px-4 py-12 sm:px-8">
          <Card className="border-border bg-card shadow-none">
            <CardContent className="p-6 text-center">
              <h1 className="text-lg font-semibold">
                No pudimos cargar tu perfil
              </h1>
              <p className="text-muted-foreground mt-2 text-sm">
                Intenta de nuevo. Tus cambios guardados siguen protegidos.
              </p>
              <Button className="mt-5" onClick={() => void refetch()}>
                Reintentar
              </Button>
            </CardContent>
          </Card>
        </main>
      </ProductShell>
    );
  }

  return (
    <ProductShell role="PATIENT">
      <div className="bg-background min-h-screen px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-5xl space-y-8">
          {/* Profile Header */}
          <MotionList>
            <Card className="border-border bg-card shadow-none">
              <CardContent className="p-5 sm:p-6">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-4 sm:gap-5">
                    <div className="relative">
                      <Avatar className="border-border h-16 w-16 rounded-full border sm:h-20 sm:w-20">
                        <AvatarImage
                          src={
                            avatarPreview ??
                            (user
                              ? avatarUrl(profileData.imageUrl, user.id)
                              : undefined)
                          }
                          alt=""
                        />
                        <AvatarFallback className="text-muted-foreground text-lg font-medium sm:text-xl">
                          {initials || "P"}
                        </AvatarFallback>
                      </Avatar>
                      {isEditing && (
                        <label
                          htmlFor="avatarUpload"
                          title="Cambiar foto de perfil"
                          className="bg-secondary text-foreground absolute -right-2 -bottom-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full shadow-sm transition-transform duration-150 ease-out hover:scale-105"
                        >
                          <Camera aria-hidden="true" className="h-4 w-4" />
                          <span className="sr-only">
                            Cambiar foto de perfil
                          </span>
                        </label>
                      )}
                      {isEditing && (
                        <input
                          id="avatarUpload"
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="sr-only"
                          onChange={(event) => {
                            handleAvatarSelected(
                              event.currentTarget.files?.[0],
                            );
                            event.currentTarget.value = "";
                          }}
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">
                        {profileData.firstName || "Tu perfil"}{" "}
                        {profileData.lastName}
                      </h1>
                      <p className="text-muted-foreground mt-1 text-sm">
                        {age === null ? "Edad no registrada" : `${age} años`}
                      </p>
                      <div className="text-muted-foreground mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <Mail className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">
                            {profileData.email || "Correo no registrado"}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {profileData.phone || "Teléfono no registrado"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                  {!isEditing ? (
                    <Button
                      onClick={() => {
                        setHasChanges(false);
                        setIsEditing(true);
                      }}
                      className="w-full sm:w-auto"
                    >
                      <Edit className="mr-2 h-4 w-4" />
                      Editar Perfil
                    </Button>
                  ) : (
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                      {hasChanges && (
                        <span
                          className="text-muted-foreground px-1 text-xs"
                          aria-live="polite"
                        >
                          Cambios sin guardar
                        </span>
                      )}
                      <Button
                        variant="outline"
                        disabled={
                          updateAccount.isPending ||
                          upsertMedicalHistory.isPending ||
                          isUploadingAvatar
                        }
                        onClick={() => {
                          setAvatarFile(null);
                          setHasChanges(false);
                          setIsEditing(false);
                        }}
                        className="flex-1 sm:flex-none"
                      >
                        <X className="mr-2 h-4 w-4" />
                        Cancelar
                      </Button>
                      <Button
                        onClick={() => void handleSave()}
                        disabled={
                          !hasChanges ||
                          updateAccount.isPending ||
                          upsertMedicalHistory.isPending ||
                          isUploadingAvatar
                        }
                        className="flex-1 sm:flex-none"
                      >
                        {updateAccount.isPending ||
                        upsertMedicalHistory.isPending ||
                        isUploadingAvatar ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Save className="mr-2 h-4 w-4" />
                        )}
                        {updateAccount.isPending ||
                        upsertMedicalHistory.isPending ||
                        isUploadingAvatar
                          ? isUploadingAvatar
                            ? `Subiendo ${Math.round(avatarProgress)}%…`
                            : "Guardando…"
                          : "Guardar"}
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </MotionList>

          {/* Health Summary */}
          <div className="border-border bg-card border-y px-4 py-4 sm:px-5">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
              {[
                [
                  "Tipo de sangre",
                  profileData.bloodType
                    ? bloodTypeLabels[profileData.bloodType]
                    : "No registrado",
                ],
                [
                  "Altura",
                  profileData.height
                    ? `${profileData.height} cm`
                    : "No registrada",
                ],
                [
                  "Peso",
                  profileData.weight
                    ? `${profileData.weight} kg`
                    : "No registrado",
                ],
                ["IMC", calculateBMI(profileData.weight, profileData.height)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground text-xs font-medium tracking-[0.08em] uppercase">
                    {label}
                  </dt>
                  <dd className="text-foreground mt-1 text-sm font-medium">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Personal Information */}
          <Card className="border-border bg-card shadow-none">
            <CardHeader className="border-border border-b px-5 py-4 sm:px-6">
              <CardTitle className="text-base">Información personal</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5 p-5 sm:p-6">
              <div className="grid gap-4 md:grid-cols-2">
                {isEditing && (
                  <div className="flex flex-wrap items-center gap-3 md:col-span-2">
                    <Label htmlFor="avatarUpload">Foto de perfil</Label>
                    <span className="text-muted-foreground text-xs">
                      JPG, PNG, WebP o AVIF · máximo 5 MB
                    </span>
                    {profileData.imageUrl && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setAvatarFile(null);
                          handleInputChange("imageUrl", "");
                        }}
                      >
                        Quitar foto
                      </Button>
                    )}
                    {isUploadingAvatar && (
                      <span
                        className="text-muted-foreground w-full text-xs"
                        aria-live="polite"
                      >
                        Subiendo foto… {Math.round(avatarProgress)}%
                      </span>
                    )}
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="firstName">Nombre</Label>
                  {isEditing ? (
                    <Input
                      id="firstName"
                      value={profileData.firstName}
                      onChange={(e) =>
                        handleInputChange("firstName", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.firstName || "No registrado"}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Apellido</Label>
                  {isEditing ? (
                    <Input
                      id="lastName"
                      value={profileData.lastName}
                      onChange={(e) =>
                        handleInputChange("lastName", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.lastName || "No registrado"}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  {isEditing ? (
                    <Input
                      id="email"
                      type="email"
                      value={profileData.email}
                      onChange={(e) =>
                        handleInputChange("email", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.email || "No registrado"}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Teléfono</Label>
                  {isEditing ? (
                    <Input
                      id="phone"
                      type="tel"
                      required
                      minLength={10}
                      value={profileData.phone}
                      onChange={(e) =>
                        handleInputChange("phone", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.phone || "No registrado"}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="birthDate">Fecha de Nacimiento</Label>
                  {isEditing ? (
                    <Input
                      id="birthDate"
                      type="date"
                      value={profileData.birthDate}
                      onChange={(e) =>
                        handleInputChange("birthDate", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2">{formatDate(profileData.birthDate)}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="gender">Género</Label>
                  {isEditing ? (
                    <Select
                      value={profileData.gender}
                      onValueChange={(value) =>
                        handleInputChange("gender", value)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="masculino">Masculino</SelectItem>
                        <SelectItem value="femenino">Femenino</SelectItem>
                        <SelectItem value="otro">Otro</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="py-2 text-sm capitalize">
                      {profileData.gender || "No registrado"}
                    </p>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="address">Dirección</Label>
                {isEditing ? (
                  <Input
                    id="address"
                    value={profileData.address}
                    onChange={(e) =>
                      handleInputChange("address", e.target.value)
                    }
                  />
                ) : (
                  <p className="py-2 text-sm">
                    {profileData.address || "No registrada"}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Medical Information */}
          <Card className="border-border bg-card shadow-none">
            <CardHeader className="border-border border-b px-5 py-4 sm:px-6">
              <CardTitle className="flex items-center text-base">
                <Heart className="text-muted-foreground mr-2 h-4 w-4" />
                Información médica
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5 p-5 sm:p-6">
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="bloodType">Tipo de Sangre</Label>
                  {isEditing ? (
                    <Select
                      value={profileData.bloodType}
                      onValueChange={(value) =>
                        handleInputChange("bloodType", value)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(bloodTypeLabels).map(
                          ([value, label]) => (
                            <SelectItem key={value} value={value}>
                              {label}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.bloodType
                        ? bloodTypeLabels[profileData.bloodType]
                        : "No registrado"}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="height">Altura (cm)</Label>
                  {isEditing ? (
                    <Input
                      id="height"
                      type="number"
                      min="0"
                      step="0.1"
                      value={profileData.height}
                      onChange={(e) =>
                        handleInputChange("height", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.height
                        ? `${profileData.height} cm`
                        : "No registrada"}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="weight">Peso (kg)</Label>
                  {isEditing ? (
                    <Input
                      id="weight"
                      type="number"
                      min="0"
                      step="0.1"
                      value={profileData.weight}
                      onChange={(e) =>
                        handleInputChange("weight", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.weight
                        ? `${profileData.weight} kg`
                        : "No registrado"}
                    </p>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="medicalHistory">Historial Médico</Label>
                {isEditing ? (
                  <Textarea
                    id="medicalHistory"
                    value={profileData.medicalHistory}
                    onChange={(e) =>
                      handleInputChange("medicalHistory", e.target.value)
                    }
                    rows={3}
                  />
                ) : (
                  <p className="py-2 text-sm">
                    {profileData.medicalHistory || "No registrado"}
                  </p>
                )}
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="allergies">Alergias</Label>
                  {isEditing ? (
                    <Textarea
                      id="allergies"
                      value={profileData.allergies}
                      onChange={(e) =>
                        handleInputChange("allergies", e.target.value)
                      }
                      rows={2}
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.allergies || "Ninguna registrada"}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="currentMedications">
                    Medicamentos Actuales
                  </Label>
                  {isEditing ? (
                    <Textarea
                      id="currentMedications"
                      value={profileData.currentMedications}
                      onChange={(e) =>
                        handleInputChange("currentMedications", e.target.value)
                      }
                      rows={2}
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.currentMedications || "Ninguno registrado"}
                    </p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Emergency Contact */}
          <Card className="border-border bg-card shadow-none">
            <CardHeader className="border-border border-b px-5 py-4 sm:px-6">
              <CardTitle className="text-base">
                Contacto de emergencia
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="emergencyContact">Nombre</Label>
                  {isEditing ? (
                    <Input
                      id="emergencyContact"
                      value={profileData.emergencyContact}
                      onChange={(e) =>
                        handleInputChange("emergencyContact", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.emergencyContact || "No registrado"}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="emergencyPhone">Teléfono</Label>
                  {isEditing ? (
                    <Input
                      id="emergencyPhone"
                      value={profileData.emergencyPhone}
                      onChange={(e) =>
                        handleInputChange("emergencyPhone", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.emergencyPhone || "No registrado"}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="emergencyRelation">Relación</Label>
                  {isEditing ? (
                    <Input
                      id="emergencyRelation"
                      value={profileData.emergencyRelation}
                      onChange={(e) =>
                        handleInputChange("emergencyRelation", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.emergencyRelation || "No registrada"}
                    </p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Appointment reminders */}
          <MotionList>
            <Card className="border-border bg-card shadow-none">
              <CardHeader className="border-border border-b px-5 py-4 sm:px-6">
                <CardTitle className="flex items-center text-base">
                  <MessageCircle className="text-muted-foreground mr-2 h-4 w-4" />
                  Mensajes de recordatorio
                </CardTitle>
                <p className="text-muted-foreground text-sm">
                  Elige los avisos de citas, seguimiento y lista de espera para
                  cada consultorio y canal.
                </p>
              </CardHeader>
              <CardContent className="space-y-5 p-5 sm:p-6">
                {isReminderPreferencesLoading ? (
                  <div className="bg-muted h-20 animate-pulse rounded-md motion-reduce:animate-none" />
                ) : isReminderPreferencesError ||
                  reminderPreferencesRes?.error ? (
                  <p className="text-destructive text-sm" role="alert">
                    No pudimos cargar tus preferencias. Actualiza la página e
                    inténtalo de nuevo.
                  </p>
                ) : reminderPreferences.length === 0 ? (
                  <p className="border-border text-muted-foreground rounded-md border border-dashed px-4 py-5 text-sm">
                    Tus preferencias aparecerán aquí cuando tengas relación con
                    un consultorio.
                  </p>
                ) : (
                  reminderPreferences.map((clinic) => (
                    <section key={clinic.id} className="space-y-3">
                      <h3 className="text-foreground text-sm font-medium">
                        {clinic.name}
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {clinic.channels.map((channel) => {
                          const isWhatsApp = channel.channel === "WHATSAPP";
                          return (
                            <div
                              key={channel.channel}
                              className="border-border space-y-3 rounded-lg border p-4"
                            >
                              <div className="flex items-center gap-3">
                                {isWhatsApp ? (
                                  <MessageCircle
                                    aria-hidden="true"
                                    className="text-muted-foreground h-4 w-4 shrink-0"
                                  />
                                ) : (
                                  <MessageSquareText
                                    aria-hidden="true"
                                    className="text-muted-foreground h-4 w-4 shrink-0"
                                  />
                                )}
                                <div>
                                  <p className="text-sm font-medium">
                                    {isWhatsApp ? "WhatsApp" : "SMS"}
                                  </p>
                                </div>
                              </div>
                              <div className="divide-y divide-[#ebebeb]">
                                {channel.purposes.map((purpose) => {
                                  const appointment =
                                    purpose.purpose === "APPOINTMENT_REMINDER";
                                  const label = appointment
                                    ? "Recordatorios de cita"
                                    : purpose.purpose === "WAITLIST_OFFER"
                                      ? "Ofertas de lista de espera"
                                      : "Fechas límite de seguimiento";
                                  return (
                                    <div
                                      key={purpose.purpose}
                                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                                    >
                                      <div className="min-w-0">
                                        <p className="text-foreground text-xs font-medium">
                                          {label}
                                        </p>
                                        <p className="text-muted-foreground mt-0.5 text-xs">
                                          {purpose.enabled
                                            ? "Activado"
                                            : "Desactivado"}
                                        </p>
                                      </div>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant={
                                          purpose.enabled
                                            ? "outline"
                                            : "default"
                                        }
                                        aria-pressed={purpose.enabled}
                                        disabled={
                                          setReminderPreference.isPending
                                        }
                                        onClick={() =>
                                          void handleReminderPreference(
                                            clinic.id,
                                            channel.channel,
                                            purpose.purpose,
                                            !purpose.enabled,
                                          )
                                        }
                                        className="shrink-0 active:scale-[0.98]"
                                      >
                                        {purpose.enabled
                                          ? "Desactivar"
                                          : "Activar"}
                                      </Button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))
                )}
                <p className="text-muted-foreground text-xs leading-5">
                  Cada propósito requiere autorización independiente. Los
                  mensajes de seguimiento usan texto neutro: nunca incluyen el
                  título, detalles ni datos clínicos de la tarea. Se programan
                  entre 9:00 y 19:00 en la zona del consultorio y sólo se envían
                  con plantilla aprobada y el servicio habilitado.
                </p>
              </CardContent>
            </Card>
          </MotionList>

          {/* Insurance Information */}
          <Card className="border-border bg-card shadow-none">
            <CardHeader className="border-border border-b px-5 py-4 sm:px-6">
              <CardTitle className="flex items-center text-base">
                <Shield className="text-muted-foreground mr-2 h-4 w-4" />
                Información del seguro
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="insuranceProvider">Proveedor de Seguro</Label>
                  {isEditing ? (
                    <Input
                      id="insuranceProvider"
                      value={profileData.insuranceProvider}
                      onChange={(e) =>
                        handleInputChange("insuranceProvider", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.insuranceProvider || "No registrado"}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="insuranceNumber">Número de Póliza</Label>
                  {isEditing ? (
                    <Input
                      id="insuranceNumber"
                      value={profileData.insuranceNumber}
                      onChange={(e) =>
                        handleInputChange("insuranceNumber", e.target.value)
                      }
                    />
                  ) : (
                    <p className="py-2 text-sm">
                      {profileData.insuranceNumber || "No registrado"}
                    </p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <TermsSettingsCard />
        </div>
      </div>
    </ProductShell>
  );
}
