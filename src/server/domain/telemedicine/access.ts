import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { clinicInstant, calendarDay } from "../availability/clinic-time";

type VideoAppointment = {
  id: string;
  clinicId: string | null;
  patientId: string;
  date: Date;
  time: string;
  duration: number;
};

export const teleconsultationConsent = {
  version: 1,
  body: "Acepto recibir esta consulta por video. Entiendo que la conexión puede interrumpirse y que mi médico puede indicar una consulta presencial si necesita explorarme. Docallia usa Daily para transmitir audio y video y no graba la consulta. Puedo retirar mi consentimiento antes de entrar o salir de la llamada en cualquier momento. Si tengo una emergencia, llamaré al 911.",
};

export function videoWindow(appointment: VideoAppointment, timeZone: string) {
  const start = clinicInstant(
    calendarDay(appointment.date),
    appointment.time,
    timeZone,
  );
  if (!start || appointment.duration <= 0) return null;
  return {
    nbf: Math.floor(start.getTime() / 1000) - 10 * 60,
    exp: Math.floor(start.getTime() / 1000) + (appointment.duration + 15) * 60,
  };
}

type VideoWindow = NonNullable<ReturnType<typeof videoWindow>>;

export function videoWindowState(window: VideoWindow, now = new Date()) {
  const seconds = now.getTime() / 1000;
  if (seconds < window.nbf) return "early";
  return seconds < window.exp ? "open" : "closed";
}

export function videoRoomName(
  appointment: VideoAppointment,
  window: VideoWindow,
) {
  return (
    "dopilot-" +
    createHash("sha256")
      .update(
        JSON.stringify([
          appointment.clinicId,
          appointment.id,
          window.nbf,
          window.exp,
        ]),
      )
      .digest("hex")
      .slice(0, 32)
  );
}

function patientSignature(
  appointment: VideoAppointment,
  window: VideoWindow,
  secret: string,
) {
  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "teleconsultation-patient-v1",
        appointment.clinicId,
        appointment.id,
        appointment.patientId,
        window.nbf,
      ]),
    )
    .digest("base64url");
}

export function verifyPatientVideoLink(
  appointment: VideoAppointment,
  window: VideoWindow,
  secret: string,
  signature: string,
) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(signature)) return false;
  return timingSafeEqual(
    Buffer.from(patientSignature(appointment, window, secret)),
    Buffer.from(signature),
  );
}

export function appointmentVideoPath(id: string) {
  return "/consulta/" + encodeURIComponent(id);
}

export function signedPatientVideoLink(
  appointment: VideoAppointment,
  timeZone: string,
  secret: string,
  appUrl: string,
) {
  const window = videoWindow(appointment, timeZone);
  if (!window) return null;
  const url = new URL(appointmentVideoPath(appointment.id), appUrl);
  url.hash = patientSignature(appointment, window, secret);
  return url.toString();
}
