"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { api } from "~/trpc/react";
import { unwrapTrpcResult } from "~/types/trpc-response";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

type Channel = "APP" | "SMS" | "WHATSAPP";
const defaultWindow = { start: "09:00", end: "13:00" };

export function WaitlistJoin({
  doctorId,
  serviceId,
  patientId,
  today,
  firstDate,
  lastDate,
}: {
  doctorId: string;
  serviceId: string;
  patientId?: string;
  today: string;
  firstDate: string;
  lastDate: string;
}) {
  const [open, setOpen] = useState(false);
  const [startDate, setStartDate] = useState(firstDate);
  const [endDate, setEndDate] = useState(lastDate);
  const [anyService, setAnyService] = useState(false);
  const [windows, setWindows] = useState<Array<typeof defaultWindow>>([]);
  const [channel, setChannel] = useState<Channel>("APP");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const join = api.waitlist.join.useMutation();
  const utils = api.useUtils();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    setError("");
    try {
      unwrapTrpcResult(
        await join.mutateAsync({
          doctorId,
          serviceId: anyService ? undefined : serviceId,
          patientId,
          preferences: { startDate, endDate, windows, channel },
        }),
      );
      setSaved(true);
      if (!patientId) await utils.waitlist.mine.invalidate();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo guardar la solicitud.",
      );
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!join.isPending) setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          {patientId ? "Agregar a lista de espera" : "Entrar a lista de espera"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Lista de espera</DialogTitle>
          <DialogDescription>
            Elige cuándo puedes asistir. Si se libera un horario compatible, se
            ofrece por orden de inscripción.
          </DialogDescription>
        </DialogHeader>
        {saved ? (
          <div className="space-y-4">
            <p role="status">La solicitud quedó registrada.</p>
            {!patientId && (
              <Button asChild>
                <Link href="/patient/lista-de-espera">
                  Ver mi lista de espera
                </Link>
              </Button>
            )}
            {patientId && (
              <Button type="button" onClick={() => setOpen(false)}>
                Cerrar
              </Button>
            )}
          </div>
        ) : (
          <form className="space-y-4" onSubmit={(event) => void submit(event)}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Label className="grid gap-2">
                Desde
                <Input
                  type="date"
                  required
                  min={today}
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                />
              </Label>
              <Label className="grid gap-2">
                Hasta
                <Input
                  type="date"
                  required
                  min={startDate}
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                />
              </Label>
            </div>
            <Label className="grid gap-2">
              Servicio
              <Select
                value={anyService ? "any" : "selected"}
                onValueChange={(value) => setAnyService(value === "any")}
              >
                <SelectTrigger aria-label="Servicio">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="selected">
                    Servicio seleccionado
                  </SelectItem>
                  <SelectItem value="any">Cualquier servicio activo</SelectItem>
                </SelectContent>
              </Select>
            </Label>
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">
                Franjas preferidas
              </legend>
              {windows.length === 0 && (
                <p className="text-muted-foreground text-sm">Cualquier hora</p>
              )}
              {windows.map((window, index) => (
                <div className="flex flex-wrap items-end gap-2" key={index}>
                  <Label className="grid gap-2">
                    Inicio
                    <Input
                      type="time"
                      required
                      value={window.start}
                      onChange={(event) =>
                        setWindows(
                          windows.map((item, i) =>
                            i === index
                              ? { ...item, start: event.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                  </Label>
                  <Label className="grid gap-2">
                    Fin
                    <Input
                      type="time"
                      required
                      value={window.end}
                      onChange={(event) =>
                        setWindows(
                          windows.map((item, i) =>
                            i === index
                              ? { ...item, end: event.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      setWindows(windows.filter((_, i) => i !== index))
                    }
                  >
                    Quitar
                  </Button>
                </div>
              ))}
              {windows.length < 3 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setWindows([...windows, defaultWindow])}
                >
                  Agregar franja
                </Button>
              )}
            </fieldset>
            <Label className="grid gap-2">
              Canal preferido
              <Select
                value={channel}
                onValueChange={(value: Channel) => setChannel(value)}
              >
                <SelectTrigger aria-label="Canal preferido">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="APP">En Docallia</SelectItem>
                  <SelectItem value="SMS">SMS</SelectItem>
                  <SelectItem value="WHATSAPP">WhatsApp</SelectItem>
                </SelectContent>
              </Select>
            </Label>
            {channel !== "APP" && (
              <p className="text-muted-foreground text-sm">
                La oferta se publica en Docallia. Para recibirla también por
                mensaje, el paciente debe activar «Ofertas de lista de espera»
                para esta clínica en su perfil.
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="submit" disabled={join.isPending}>
                {join.isPending ? "Guardando…" : "Guardar solicitud"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
