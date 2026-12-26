export const clinicalOrderLabels = {
  LABORATORIO: "Orden de laboratorio",
  IMAGEN: "Orden de imagen",
  REFERENCIA: "Referencia médica",
} as const;

export const professionalImageMaxBytes = 1024 * 1024;
export const professionalImageTypes = ["image/png", "image/jpeg"] as const;
