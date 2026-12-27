"use client";

import { useId, useState, type FormEvent } from "react";

import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  professionalImageMaxBytes,
  professionalImageTypes,
} from "~/lib/clinical-documents";
import { api } from "~/trpc/react";

export function ProfessionalProfileCard() {
  const utils = api.useUtils();
  const profileQuery = api.clinical.myProfessionalProfile.useQuery();
  const update = api.clinical.updateProfessionalProfile.useMutation();
  const [result, setResult] = useState<{ error: boolean; message: string }>();
  const profile = profileQuery.data?.result;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setResult(undefined);
    const values = {
      degreeInstitution: String(fields.get("degreeInstitution") ?? "").trim(),
      specialtyLicense: String(fields.get("specialtyLicense") ?? "").trim(),
      signatureRfc: String(fields.get("signatureRfc") ?? "").trim(),
      specialtyInstitution: String(
        fields.get("specialtyInstitution") ?? "",
      ).trim(),
    };
    if (
      !values.degreeInstitution ||
      (values.specialtyLicense && !values.specialtyInstitution)
    ) {
      const message = !values.degreeInstitution
        ? "Captura la institución que expidió el título."
        : "Captura la institución de especialidad.";
      setResult({ error: true, message });
      return;
    }
    try {
      const response = await update.mutateAsync(values);
      setResult({ error: Boolean(response.error), message: response.message });
      if (!response.error)
        void utils.clinical.myProfessionalProfile.invalidate();
    } catch {
      setResult({
        error: true,
        message: "No se pudo guardar el perfil profesional.",
      });
    }
  };

  return (
    <Card id="professional-profile" className="scroll-mt-4">
      <CardHeader>
        <CardTitle>Datos para recetas y órdenes</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {profileQuery.isLoading && (
          <p role="status">Cargando datos profesionales…</p>
        )}
        {!profileQuery.isLoading && !profile && (
          <div className="space-y-2">
            <p role="alert">
              {profileQuery.data?.message ??
                "No se pudieron cargar los datos profesionales."}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void profileQuery.refetch()}
            >
              Reintentar
            </Button>
          </div>
        )}
        {profile && (
          <>
            <form className="space-y-4" onSubmit={save}>
              <div className="space-y-2">
                <Label htmlFor="degree-institution">
                  Institución que expidió el título
                </Label>
                <Input
                  id="degree-institution"
                  name="degreeInstitution"
                  maxLength={250}
                  defaultValue={profile.degreeInstitution}
                  required
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="specialty-license">
                    Cédula de especialidad (si aplica)
                  </Label>
                  <Input
                    id="specialty-license"
                    name="specialtyLicense"
                    maxLength={80}
                    defaultValue={profile.specialtyLicense}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="specialty-institution">
                    Institución de especialidad
                  </Label>
                  <Input
                    id="specialty-institution"
                    name="specialtyInstitution"
                    maxLength={250}
                    defaultValue={profile.specialtyInstitution}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="signature-rfc">
                  RFC para e.firma (opcional)
                </Label>
                <Input
                  id="signature-rfc"
                  name="signatureRfc"
                  maxLength={13}
                  minLength={13}
                  autoCapitalize="characters"
                  spellCheck={false}
                  defaultValue={profile.signatureRfc}
                />
              </div>
              {result && (
                <p role={result.error ? "alert" : "status"} className="text-sm">
                  {result.message}
                </p>
              )}
              <Button type="submit" disabled={update.isPending}>
                {update.isPending
                  ? "Guardando…"
                  : "Guardar datos profesionales"}
              </Button>
            </form>
            <div className="border-border grid gap-4 border-t pt-4 sm:grid-cols-2">
              <ProfessionalImageField
                kind="signature"
                label="Imagen de la firma"
                configured={profile.hasSignature}
                refresh={profileQuery.refetch}
              />
              <ProfessionalImageField
                kind="logo"
                label="Logotipo del membrete"
                configured={profile.hasLogo}
                refresh={profileQuery.refetch}
              />
            </div>
            <p className="text-muted-foreground text-sm">
              La imagen de la firma se incluye en los PDF vigentes que
              descarguen tus pacientes. Firma a mano el documento impreso cuando
              corresponda.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ProfessionalImageField({
  kind,
  label,
  configured,
  refresh,
}: {
  kind: "signature" | "logo";
  label: string;
  configured: boolean;
  refresh: () => Promise<unknown>;
}) {
  const id = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const saveImage = async (file?: File) => {
    setError("");
    if (
      file &&
      (file.size > professionalImageMaxBytes ||
        !professionalImageTypes.some((type) => type === file.type))
    ) {
      setError("Selecciona una imagen PNG o JPG de hasta 1 MB.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch(
        `/api/clinical/professional-profile/images/${kind}`,
        file
          ? {
              method: "PUT",
              headers: { "Content-Type": file.type },
              body: file,
            }
          : { method: "DELETE" },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? "No se pudo actualizar la imagen.");
      }
      await refresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo actualizar la imagen.",
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label} (opcional)</Label>
      <Input
        id={id}
        type="file"
        accept={professionalImageTypes.join(",")}
        disabled={pending}
        aria-describedby={`${id}-status`}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void saveImage(file);
        }}
      />
      <p
        id={`${id}-status`}
        role="status"
        className="text-muted-foreground text-sm"
      >
        {pending
          ? "Actualizando imagen…"
          : configured
            ? "Imagen guardada"
            : "PNG o JPG, hasta 1 MB"}
      </p>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      {configured && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => void saveImage()}
        >
          Quitar imagen
        </Button>
      )}
    </div>
  );
}
