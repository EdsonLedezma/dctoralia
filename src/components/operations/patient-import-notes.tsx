"use client";

import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { api } from "~/trpc/react";

export function PatientImportNotes({ patientId }: { patientId: string }) {
  const notes = api.patientsImport.notes.useQuery({ patientId });
  if (notes.error) {
    return (
      <p role="alert" className="text-sm">
        No pudimos cargar las notas de importación.
      </p>
    );
  }
  if (!notes.data) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Notas de importación</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm wrap-break-word whitespace-pre-wrap">
          {notes.data}
        </p>
      </CardContent>
    </Card>
  );
}
