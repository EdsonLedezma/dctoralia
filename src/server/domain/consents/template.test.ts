import { describe, expect, it } from "vitest";

import { consentTemplateInput, renderConsentTemplate } from "./template";

describe("plantillas de consentimiento informado", () => {
  it("renders the four variables in title and body without interpolating the supplied values", () => {
    const variables = {
      paciente: "María $& {{doctor}}",
      doctor: "Ana Rubio",
      procedimiento: "Procedimiento acordado",
      fecha: "23 de diciembre de 2026",
    };
    expect(renderConsentTemplate("Carta para {{ paciente }}", variables)).toBe(
      "Carta para María $& {{doctor}}",
    );
    expect(
      renderConsentTemplate(
        "{{doctor}} · {{procedimiento}} · {{fecha}} · {{doctor}}",
        variables,
      ),
    ).toBe(
      "Ana Rubio · Procedimiento acordado · 23 de diciembre de 2026 · Ana Rubio",
    );
  });

  it("rejects unsupported placeholders in either field", () => {
    expect(
      consentTemplateInput.safeParse({
        title: "Para {{sede}}",
        body: "Paciente {{paciente}}",
      }).success,
    ).toBe(false);
    expect(
      consentTemplateInput.safeParse({
        title: "Carta",
        body: "Consentimiento para {{direccion}}",
      }).success,
    ).toBe(false);
    expect(
      consentTemplateInput.safeParse({
        title: "Carta",
        body: "Consentimiento para {{ procedimiento }}",
      }).success,
    ).toBe(true);
  });
});
