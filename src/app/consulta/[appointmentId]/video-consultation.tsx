"use client";

import { useEffect, useRef, useState } from "react";
import { authPageHref } from "~/components/auth/auth-navigation";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { ClinicalPatientView } from "~/components/clinical/clinical-patient-view";
import { api, type RouterOutputs } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";

type Lobby = NonNullable<RouterOutputs["telemedicine"]["lobby"]["result"]>;

export function VideoConsultation({
  appointmentId,
}: {
  appointmentId: string;
}) {
  const [lobby, setLobby] = useState<Lobby>();
  const [iframeUrl, setIframeUrl] = useState("");
  const [message, setMessage] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [clinicalOpen, setClinicalOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const [preview, setPreview] = useState(false);
  const signature = useRef<string | undefined>(undefined);
  const stream = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const meter = useRef<HTMLMeterElement>(null);
  const mounted = useRef(false);
  const { mutate: loadLobby } = api.telemedicine.lobby.useMutation({
    onSuccess(response) {
      if (!response.result) {
        setLobby(undefined);
        setMessage(response.message);
      } else {
        setLobby(response.result);
        setMessage("");
      }
    },
    onError: () =>
      setMessage("No se pudo abrir la sala de espera. Inténtalo de nuevo."),
  });
  const join = api.telemedicine.join.useMutation({ gcTime: 0 });
  const attendance = api.appointments.recordAttendance.useMutation();
  const [startingClinical, setStartingClinical] = useState(false);

  useEffect(() => {
    mounted.current = true;
    const fragment = window.location.hash.slice(1);
    if (/^[A-Za-z0-9_-]{43}$/.test(fragment)) {
      signature.current = fragment;
      window.history.replaceState(null, "", window.location.pathname);
    }
    loadLobby({ appointmentId, signature: signature.current });
    return () => {
      mounted.current = false;
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, [appointmentId, loadLobby]);

  useEffect(() => {
    if (!preview || !video.current || !stream.current) return;
    video.current.srcObject = stream.current;
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    const source = audio.createMediaStreamSource(stream.current);
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const timer = window.setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      meter.current?.setAttribute(
        "value",
        String(Math.max(...samples.map((sample) => Math.abs(sample - 128)))),
      );
    }, 120);
    return () => {
      window.clearInterval(timer);
      source.disconnect();
      void audio.close();
    };
  }, [preview]);

  useEffect(() => {
    if (lobby?.state !== "waiting" || iframeUrl) return;
    const timer = window.setInterval(
      () => loadLobby({ appointmentId, signature: signature.current }),
      10_000,
    );
    return () => window.clearInterval(timer);
  }, [appointmentId, iframeUrl, loadLobby, lobby?.state]);

  function stopTest() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setPreview(false);
  }

  async function testDevices() {
    setTesting(true);
    setMessage("");
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      if (!mounted.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      setPreview(true);
    } catch {
      setMessage(
        "No se pudo activar la cámara y el micrófono. Revisa los permisos del navegador.",
      );
    } finally {
      if (mounted.current) setTesting(false);
    }
  }

  async function enterRoom() {
    stopTest();
    setMessage("");
    try {
      const frame = unwrapTrpcResult(
        await join.mutateAsync({
          appointmentId,
          signature: signature.current,
          consentVersion: accepted ? lobby?.consent?.version : undefined,
        }),
      );
      if (frame.iframeUrl) setIframeUrl(frame.iframeUrl);
      else
        setMessage(
          "El profesional aún no abre la sala. Puedes comprobar el acceso de nuevo.",
        );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "No pudimos abrir la sala.",
      );
    } finally {
      join.reset();
    }
  }

  async function openClinicalView() {
    setMessage("");
    setStartingClinical(true);
    try {
      for (const action of ["CHECK_IN", "START_CONSULTATION"] as const) {
        unwrapTrpcResult(
          await attendance.mutateAsync({ id: appointmentId, action }),
        );
      }
      setClinicalOpen(true);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "No pudimos abrir el expediente.",
      );
    } finally {
      setStartingClinical(false);
    }
  }

  return (
    <main className="mx-auto max-w-screen-2xl space-y-4 px-4 py-6 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Consulta por video
        </h1>
        {iframeUrl && (
          <Button variant="outline" onClick={() => setIframeUrl("")}>
            Salir de la llamada
          </Button>
        )}
      </header>
      {message && (
        <p role="status" className="text-muted-foreground text-sm">
          {message}
        </p>
      )}
      {iframeUrl || clinicalOpen ? (
        <div
          className={
            clinicalOpen && iframeUrl
              ? "grid gap-4 lg:grid-cols-2"
              : "space-y-4"
          }
        >
          {iframeUrl && (
            <iframe
              title="Videollamada de la consulta"
              src={iframeUrl}
              allow="camera; microphone; autoplay; fullscreen"
              referrerPolicy="no-referrer"
              className="border-border bg-card h-[55dvh] min-h-80 w-full rounded-2xl border lg:sticky lg:top-4 lg:h-[80dvh]"
            />
          )}
          {iframeUrl && lobby?.role === "doctor" && !clinicalOpen && (
            <Button
              disabled={startingClinical}
              onClick={() => void openClinicalView()}
            >
              {startingClinical
                ? "Abriendo expediente…"
                : "Registrar llegada e iniciar atención"}
            </Button>
          )}
          {clinicalOpen && lobby?.patientId && (
            <section
              aria-label="Expediente de la consulta"
              className="border-border rounded-2xl border"
            >
              <ClinicalPatientView
                patientId={lobby.patientId}
                appointmentIntent={appointmentId}
                embedded
              />
            </section>
          )}
        </div>
      ) : (
        <Card className="max-w-xl">
          <CardContent className="space-y-5">
            <h2 className="text-lg font-medium">Sala de espera</h2>
            {!lobby && !message && <p role="status">Comprobando el acceso…</p>}
            {lobby?.state === "early" && (
              <p>
                La sala abre a las{" "}
                {new Date(lobby.opensAt).toLocaleTimeString("es-MX", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                , diez minutos antes de la cita.
              </p>
            )}
            {lobby?.state === "unconfirmed" && (
              <p>El consultorio aún debe confirmar la cita.</p>
            )}
            {lobby?.state === "closed" && (
              <p>La sala de esta cita está cerrada.</p>
            )}
            {lobby && ["early", "unconfirmed"].includes(lobby.state) && (
              <Button
                variant="outline"
                onClick={() =>
                  loadLobby({ appointmentId, signature: signature.current })
                }
              >
                Actualizar acceso
              </Button>
            )}
            {lobby && (lobby.state === "open" || lobby.state === "waiting") && (
              <>
                {lobby.state === "waiting" && (
                  <p role="status" className="text-muted-foreground text-sm">
                    En espera de que el profesional abra la sala.
                  </p>
                )}
                <div className="space-y-2">
                  <Button
                    variant="outline"
                    disabled={testing || join.isPending}
                    onClick={preview ? stopTest : () => void testDevices()}
                  >
                    {preview
                      ? "Terminar prueba"
                      : testing
                        ? "Probando…"
                        : "Probar cámara y micrófono"}
                  </Button>
                  {preview && (
                    <>
                      <video
                        ref={video}
                        autoPlay
                        muted
                        playsInline
                        className="bg-muted aspect-video w-full rounded-xl"
                      />
                      <label className="flex items-center gap-2 text-sm">
                        Nivel del micrófono
                        <meter ref={meter} min={0} max={128} defaultValue={0} />
                      </label>
                    </>
                  )}
                </div>
                {lobby.consent && (
                  <div className="border-border space-y-3 rounded-xl border p-4">
                    <h3 className="text-sm font-medium">
                      Consentimiento de teleconsulta
                    </h3>
                    <p
                      id="video-consent-text"
                      className="text-muted-foreground text-sm"
                    >
                      {lobby.consent.body}
                    </p>
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <Checkbox
                        checked={accepted}
                        onCheckedChange={(value) => setAccepted(value === true)}
                        aria-describedby="video-consent-text"
                      />
                      Acepto recibir la consulta por video
                    </label>
                  </div>
                )}
                <Button
                  disabled={
                    join.isPending ||
                    testing ||
                    Boolean(lobby.consent && !accepted)
                  }
                  onClick={() => void enterRoom()}
                >
                  {join.isPending ? "Conectando…" : "Entrar a la videollamada"}
                </Button>
              </>
            )}
            {lobby?.role === "patient" && (
              <Button variant="link" asChild>
                <a
                  href={
                    lobby.guest
                      ? authPageHref("/login", "/patient/medical-history")
                      : "/patient/medical-history"
                  }
                >
                  Ver mis recetas e historial
                </a>
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
