import { describe, expect, it } from "vitest";

import {
  appendQuickPhrase,
  applySoapTemplate,
  noteTemplateInput,
} from "./templates";

const blank = { subjective: "", objective: "", assessment: "", plan: "" };
const template = {
  subjective: "Subjetivo de plantilla",
  objective: "Objetivo de plantilla",
  assessment: "Valoración de plantilla",
  plan: "Plan de plantilla",
};

describe("plantillas SOAP y frases rápidas", () => {
  it("fills empty fields while preserving what the doctor entered", () => {
    expect(
      applySoapTemplate(
        { ...blank, subjective: "Anamnesis registrada", plan: " " },
        template,
      ),
    ).toEqual({ ...template, subjective: "Anamnesis registrada" });
  });

  it("appends phrases with a line break and validates nonempty templates", () => {
    expect(appendQuickPhrase("Nota clínica  ", " Frase rápida ")).toBe(
      "Nota clínica\nFrase rápida",
    );
    expect(appendQuickPhrase("", "Frase rápida")).toBe("Frase rápida");
    expect(
      noteTemplateInput.safeParse({
        ...blank,
        name: "Consulta",
        specialty: "Medicina general",
      }).success,
    ).toBe(false);
    expect(
      noteTemplateInput.safeParse({
        ...template,
        name: "Consulta",
        specialty: "Medicina general",
      }).success,
    ).toBe(true);
  });
});
