import { describe, expect, it } from "vitest";
import { isPrivatePath } from "./private-paths";

describe("rutas fuera de la analítica", () => {
  it("excluye pantallas con enlaces o tokens personales", () => {
    for (const path of [
      "/activar",
      "/activar/",
      "/recuperar",
      "/recuperar/nueva",
      "/lista-de-espera/oferta",
      "/consulta/abc",
    ])
      expect(isPrivatePath(path)).toBe(true);
  });
  it("mantiene las páginas públicas", () => {
    for (const path of ["/", "/doctores", "/activarse", "/recuperarse"])
      expect(isPrivatePath(path)).toBe(false);
  });
});
