"use client";

import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import {
  LEGAL_REVIEW_WARNING, privacyNoticeFields, type PrivacyNotice,
} from "~/lib/legal/clinic-privacy";
import { api, type RouterOutputs } from "~/trpc/react";

type Configuration = RouterOutputs["clinicLegal"]["configuration"];
const keys = Object.keys(privacyNoticeFields) as (keyof PrivacyNotice)[];

export function NoticeEditor({ configuration }: { configuration: Configuration }) {
  const { notice, template, clinicId } = configuration;
  const [fields, setFields] = useState<PrivacyNotice>(notice?.fields ?? template);
  const [reviewed, setReviewed] = useState(false);
  const utils = api.useUtils();
  const publish = api.clinicLegal.publishNotice.useMutation({
    onSuccess: () => utils.clinicLegal.configuration.invalidate(),
  });
  const incomplete = keys.some((key) => !fields[key].trim());

  return (
    <Card id="aviso-de-privacidad">
      <CardHeader>
        <CardTitle>Aviso de privacidad de la clínica</CardTitle>
        <p className="text-muted-foreground text-sm">
          {notice
            ? `Versión ${notice.version} publicada el ${notice.publishedAt.toLocaleDateString("es-MX", { dateStyle: "long" })}. Cada publicación crea una versión nueva.`
            : "Aún no publicas un aviso. Se mostrará en la reserva, el portal y las confirmaciones de cita."}
        </p>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            publish.mutate({ clinicId, previousVersion: notice?.version ?? 0, fields, reviewed: true });
          }}
        >
          <Alert>
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>Requiere revisión legal</AlertTitle>
            <AlertDescription>{LEGAL_REVIEW_WARNING} Este aviso sólo lo ves tú; no se muestra al paciente.</AlertDescription>
          </Alert>
          {keys.map((key) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={`notice-${key}`}>{privacyNoticeFields[key]}</Label>
              {key === "name" ? (
                <Input id={`notice-${key}`} value={fields[key]} maxLength={250}
                  onChange={(event) => setFields({ ...fields, [key]: event.target.value })} />
              ) : (
                <Textarea id={`notice-${key}`} value={fields[key]} maxLength={2500} rows={key === "address" || key === "contact" ? 2 : 4}
                  onChange={(event) => setFields({ ...fields, [key]: event.target.value })} />
              )}
            </div>
          ))}
          <div className="flex items-start gap-3">
            <Checkbox id="notice-reviewed" checked={reviewed} onCheckedChange={(value) => setReviewed(value === true)} />
            <Label htmlFor="notice-reviewed" className="leading-5 font-normal">
              Revisé el texto con asesoría legal y corresponde a la operación de la clínica.
            </Label>
          </div>
          {publish.error && <p role="alert" className="text-sm">{publish.error.message}</p>}
          {publish.isSuccess && <p role="status" className="text-sm">Publicaste la versión {publish.data.version}.</p>}
          <Button type="submit" disabled={!reviewed || incomplete || publish.isPending}>
            {publish.isPending ? "Publicando…" : notice ? "Publicar nueva versión" : "Publicar aviso"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
