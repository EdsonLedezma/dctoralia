"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { OperationsShell } from "~/components/operations/operations-shell";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  maxImportBytes,
  maxImportRows,
} from "~/server/domain/patients-import/csv";
import { api, type RouterOutputs } from "~/trpc/react";

type Preview = RouterOutputs["patientsImport"]["preview"];

const pageSize = 25;
const birthDateFormat = new Intl.DateTimeFormat("es-MX", {
  timeZone: "UTC",
  dateStyle: "short",
});

export function PatientImport() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{
    clinicId: string;
    csv: string;
    rows: Preview;
  }>();
  const [result, setResult] =
    useState<RouterOutputs["patientsImport"]["commit"]>();
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [page, setPage] = useState(0);
  const [contactConsent, setContactConsent] = useState(false);
  const running = useRef(false);
  const workspace = api.workspace.listMine.useQuery();
  const clinicId = workspace.data?.result?.activeClinicId;
  const clinic = workspace.data?.result?.workspaces.find(
    (item) => item.clinicId === clinicId,
  );
  const utils = api.useUtils();
  const previewFile = api.patientsImport.preview.useMutation();
  const commit = api.patientsImport.commit.useMutation();
  const busy = reading || previewFile.isPending || commit.isPending;
  const eligible = preview?.rows.filter(({ errors }) => !errors.length) ?? [];
  const problems = preview?.rows.filter(({ errors }) => errors.length) ?? [];
  const rows = (onlyErrors ? problems : preview?.rows) ?? [];
  const pages = Math.ceil(rows.length / pageSize);

  async function inspectFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || !file || !clinicId) return;
    if (file.size > maxImportBytes) {
      setError("El archivo supera los 2 MB.");
      return;
    }

    running.current = true;
    setReading(true);
    setError("");
    setPreview(undefined);
    setResult(undefined);
    setContactConsent(false);
    try {
      let csv: string;
      try {
        csv = new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        );
      } catch {
        throw new Error("No se pudo leer el archivo como CSV UTF-8.");
      }
      const rows = await previewFile.mutateAsync({ clinicId, csv });
      setOnlyErrors(false);
      setPage(0);
      setPreview({ clinicId, csv, rows });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo revisar el archivo.",
      );
    } finally {
      running.current = false;
      setReading(false);
    }
  }

  async function importRows() {
    if (
      !preview ||
      running.current ||
      preview.clinicId !== clinicId ||
      !eligible.length
    )
      return;
    running.current = true;
    setError("");
    try {
      const feedback = await commit.mutateAsync({
        clinicId: preview.clinicId,
        csv: preview.csv,
        approvedRows: eligible.map(({ row }) => row),
        contactConsent,
      });
      setResult(feedback);
      setPreview(undefined);
      await utils.doctor.getMyPatients.invalidate();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo importar el archivo.",
      );
    } finally {
      running.current = false;
    }
  }

  return (
    <OperationsShell>
      <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-8">
        <header className="space-y-3">
          <Link
            className="text-muted-foreground text-sm underline-offset-4 hover:underline"
            href="/dashboard/patients"
          >
            Volver a Pacientes
          </Link>
          <h1 className="text-3xl font-semibold tracking-tight">
            Importar pacientes
          </h1>
          {clinic && (
            <p className="text-muted-foreground text-sm">
              Consultorio · {clinic.name}
            </p>
          )}
        </header>

        <Card>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(event) => void inspectFile(event)}
            >
              <div className="space-y-2">
                <Label htmlFor="patient-csv">Archivo CSV (UTF-8)</Label>
                <Input
                  id="patient-csv"
                  type="file"
                  accept=".csv,text/csv"
                  disabled={busy}
                  aria-describedby="patient-csv-help"
                  onChange={(event) => {
                    setFile(event.target.files?.item(0) ?? null);
                    setPreview(undefined);
                    setResult(undefined);
                    setError("");
                  }}
                />
                <p
                  id="patient-csv-help"
                  className="text-muted-foreground text-sm"
                >
                  Hasta {maxImportRows.toLocaleString("es-MX")} filas y 2 MB.
                  Incluye nombre y un teléfono o correo por paciente. Puedes
                  agregar fecha de nacimiento (AAAA-MM-DD o DD/MM/AAAA), sexo y
                  notas. Se aceptan encabezados en español o inglés.
                </p>
              </div>
              {!workspace.isPending && !clinicId && (
                <p role="status" className="text-sm">
                  Selecciona un consultorio para importar pacientes.
                </p>
              )}
              <Button type="submit" disabled={busy || !file || !clinicId}>
                {reading ? "Revisando…" : "Revisar archivo"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {error && (
          <p role="alert" className="text-sm">
            {error}
          </p>
        )}

        {preview && (
          <Card>
            <CardHeader>
              <CardTitle>Vista previa</CardTitle>
              <p role="status" className="text-muted-foreground text-sm">
                {eligible.length} listas para importar · {problems.length} con
                errores o duplicados
              </p>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <Checkbox
                  checked={contactConsent}
                  disabled={busy}
                  onCheckedChange={(value) => setContactConsent(value === true)}
                />
                Mis pacientes autorizaron mensajes por WhatsApp
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setOnlyErrors(!onlyErrors);
                    setPage(0);
                  }}
                  aria-pressed={onlyErrors}
                  disabled={!problems.length || busy}
                >
                  Solo filas con problemas
                </Button>
                <Button
                  onClick={() => void importRows()}
                  disabled={
                    !eligible.length || busy || preview.clinicId !== clinicId
                  }
                >
                  {commit.isPending
                    ? "Importando…"
                    : `Importar ${eligible.length} pacientes`}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <ul className="divide-border divide-y">
                {rows
                  .slice(page * pageSize, (page + 1) * pageSize)
                  .map((row) => (
                    <li
                      className="grid gap-1 py-3 text-sm sm:grid-cols-[4rem_minmax(0,1fr)_minmax(0,1fr)] sm:gap-4"
                      key={row.row}
                    >
                      <p className="text-muted-foreground">Fila {row.row}</p>
                      <div className="min-w-0 break-words">
                        <p className="font-medium">
                          {row.name || "Sin nombre"}
                        </p>
                        <p>
                          {[row.phone, row.email].filter(Boolean).join(" · ")}
                        </p>
                        <p className="text-muted-foreground">
                          {[
                            row.birthDate &&
                              birthDateFormat.format(row.birthDate),
                            row.gender,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        {row.notes && (
                          <details>
                            <summary>Notas</summary>
                            <p className="whitespace-pre-wrap">{row.notes}</p>
                          </details>
                        )}
                      </div>
                      {row.errors.length ? (
                        <ul className="list-inside list-disc">
                          {row.errors.map((problem) => (
                            <li key={problem}>{problem}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-muted-foreground">
                          Lista para importar
                        </p>
                      )}
                    </li>
                  ))}
              </ul>
              {pages > 1 && (
                <div className="flex flex-wrap items-center gap-3 pt-4">
                  <Button
                    variant="outline"
                    disabled={page === 0}
                    onClick={() => setPage(page - 1)}
                  >
                    Anterior
                  </Button>
                  <span aria-live="polite" className="text-sm">
                    Página {page + 1} de {pages}
                  </span>
                  <Button
                    variant="outline"
                    disabled={page + 1 >= pages}
                    onClick={() => setPage(page + 1)}
                  >
                    Siguiente
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {result && (
          <Card>
            <CardHeader>
              <CardTitle>Resultado de la importación</CardTitle>
              <p role="status" className="text-sm">
                {result.imported} pacientes importados · {result.skipped.length}{" "}
                filas omitidas
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {result.skipped.length > 0 && (
                <details>
                  <summary>Ver filas omitidas</summary>
                  <ul className="mt-2 list-inside list-disc text-sm">
                    {result.skipped.map(({ row, errors }) => (
                      <li key={row}>
                        Fila {row} · {errors.join(" ")}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <p className="text-muted-foreground text-sm">
                No enviamos invitaciones automáticas. Desde Pacientes puedes
                invitar a cada persona a crear su contraseña.
              </p>
              <Button asChild>
                <Link href="/dashboard/patients">Ver pacientes</Link>
              </Button>
            </CardContent>
          </Card>
        )}
      </main>
    </OperationsShell>
  );
}
