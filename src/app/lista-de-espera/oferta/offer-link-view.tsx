"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { authPageHref } from "~/components/auth/auth-navigation";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { api } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";

const route = "/lista-de-espera/oferta";
const tokenKey = "dopilot-waitlist-offer";

export function OfferLinkView() {
  const { status, data: session } = useSession();
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [appointmentId, setAppointmentId] = useState<string | null>(null);
  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    const value = fragment || sessionStorage.getItem(tokenKey) || "";
    if (fragment) window.history.replaceState(null, "", route);
    if (fragment) sessionStorage.setItem(tokenKey, fragment);
    setToken(/^[\w-]{43}$/.test(value) ? value : "");
  }, []);
  const offer = api.waitlist.byToken.useMutation();
  const loadOffer = offer.mutate;
  const isPatient = session?.user.role === "PATIENT";
  useEffect(() => {
    if (isPatient && token) loadOffer({ token });
  }, [isPatient, token, loadOffer]);
  const accept = api.waitlist.accept.useMutation();
  const item = offer.data?.result;
  const id = appointmentId ?? item?.appointmentId;

  async function book() {
    if (!token) return;
    setError("");
    try {
      const result = unwrapTrpcResult(await accept.mutateAsync({ token }));
      sessionStorage.removeItem(tokenKey);
      setAppointmentId(result.id);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo solicitar la cita.",
      );
    }
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <Card>
        <CardHeader>
          <CardTitle>Oferta de lista de espera</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {status === "loading" || token === null ? (
            <p role="status">Cargando oferta…</p>
          ) : !token ? (
            <p role="alert">El enlace de la oferta no es válido.</p>
          ) : status === "unauthenticated" ? (
            <>
              <p>Inicia sesión con tu cuenta de paciente para ver la oferta.</p>
              <Button asChild>
                <Link
                  href={authPageHref("/login", route)}
                  onClick={() => sessionStorage.setItem(tokenKey, token)}
                >
                  Iniciar sesión
                </Link>
              </Button>
            </>
          ) : session?.user.role !== "PATIENT" ? (
            <p role="alert">Abre el enlace con tu cuenta de paciente.</p>
          ) : id ? (
            <Button asChild>
              <Link href={`/patient/appointments/${id}`}>
                Ver cita solicitada
              </Link>
            </Button>
          ) : offer.isIdle || offer.isPending ? (
            <p role="status">Consultando horario…</p>
          ) : offer.isError || offer.data?.error ? (
            <p role="alert">
              {offer.data?.message ?? "No se pudo cargar la oferta."}
            </p>
          ) : (
            item && (
              <>
                <p>
                  {item.entry.clinic.name} ·{" "}
                  {item.date.toLocaleDateString("es-MX", { timeZone: "UTC" })} a
                  las {item.time}
                </p>
                {item.status === "PENDING" &&
                item.entry.status === "OFFERED" &&
                item.expiresAt > item.asOf ? (
                  <Button
                    disabled={accept.isPending}
                    onClick={() => void book()}
                  >
                    Solicitar cita
                  </Button>
                ) : (
                  <p>
                    {item.status === "UNAVAILABLE"
                      ? "El horario ya no está disponible."
                      : "La oferta ya venció."}
                  </p>
                )}
              </>
            )
          )}
          {error && <p role="alert">{error}</p>}
        </CardContent>
      </Card>
    </main>
  );
}
