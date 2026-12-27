import { describe, expect, it } from "vitest";
import {
  signedPatientVideoLink,
  verifyPatientVideoLink,
  videoRoomName,
  videoWindow,
  videoWindowState,
} from "./access";

const appointment = {
  id: "cappointment",
  clinicId: "cclinic",
  patientId: "cpatient",
  date: new Date("2026-12-24T00:00:00Z"),
  time: "10:00",
  duration: 30,
};
const zone = "America/Mexico_City";
const key = "test-only-signing-secret";
const origin = "https://dopilot.example";

describe("teleconsultation access", () => {
  it("uses the local appointment date with an inclusive opening and exclusive close", () => {
    const window = videoWindow(appointment, zone)!;
    expect(new Date(window.nbf * 1000).toISOString()).toBe(
      "2026-12-24T15:50:00.000Z",
    );
    expect(new Date(window.exp * 1000).toISOString()).toBe(
      "2026-12-24T16:45:00.000Z",
    );
    expect(videoWindowState(window, new Date(window.nbf * 1000 - 1))).toBe(
      "early",
    );
    expect(videoWindowState(window, new Date(window.nbf * 1000))).toBe("open");
    expect(videoWindowState(window, new Date(window.exp * 1000 - 1))).toBe(
      "open",
    );
    expect(videoWindowState(window, new Date(window.exp * 1000))).toBe(
      "closed",
    );
    expect(videoWindow({ ...appointment, time: "25:00" }, zone)).toBeNull();
  });

  it("binds signed patient links to the appointment, clinic, patient, and scheduled time", () => {
    const window = videoWindow(appointment, zone)!;
    const link = new URL(
      signedPatientVideoLink(appointment, zone, key, origin)!,
    );
    const signature = link.hash.slice(1);
    expect(link.pathname).toBe("/consulta/cappointment");
    expect(link.search).toBe("");
    expect(verifyPatientVideoLink(appointment, window, key, signature)).toBe(
      true,
    );
    expect(
      verifyPatientVideoLink(appointment, window, key, "A".repeat(43)),
    ).toBe(false);
    for (const change of [
      { patientId: "other" },
      { clinicId: "other" },
      { id: "other" },
      { time: "11:00" },
    ]) {
      const another = { ...appointment, ...change };
      expect(
        verifyPatientVideoLink(
          another,
          videoWindow(another, zone)!,
          key,
          signature,
        ),
      ).toBe(false);
    }
    expect(videoRoomName(appointment, window)).not.toBe(
      videoRoomName(
        appointment,
        videoWindow({ ...appointment, duration: 60 }, zone)!,
      ),
    );
  });
});
