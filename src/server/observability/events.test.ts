import { describe, expect, it } from "vitest";
import { errorKind, scrubErrorEvent } from "./events";

describe("Sentry error payload", () => {
  it("keeps only fixed error metadata even when raw telemetry contains personal data", () => {
    const safe = scrubErrorEvent({
      tags: {
        source: "clinical.upload",
        kind: "TypeError",
        patient: "Persona",
      },
      request: {
        url: "https://example.test/paciente/identificador",
        data: { clinicalRecord: "Contenido de prueba" },
        headers: { Authorization: "token de prueba" },
      },
      user: { email: "paciente@example.test", ip_address: "192.0.2.1" },
      extra: { input: { name: "Persona" } },
      breadcrumbs: [{ message: "Texto ingresado" }],
      exception: { values: [{ value: "Error para paciente@example.test" }] },
    });

    expect(safe).toEqual({
      event_id: undefined,
      timestamp: undefined,
      platform: "javascript",
      level: "error",
      environment: "test",
      exception: { values: [{ type: "TypeError", value: "clinical.upload" }] },
      tags: { source: "clinical.upload", kind: "TypeError" },
      fingerprint: ["clinical.upload", "TypeError"],
    });
  });

  it("rejects unsolicited events and uses a generic category for unknown error names", () => {
    const error = new Error("Texto ingresado");
    error.name = "Nombre Completo";
    expect(errorKind(error)).toBe("Error");
    expect(scrubErrorEvent({ tags: { source: "Nombre Completo" } })).toBeNull();
  });
});
