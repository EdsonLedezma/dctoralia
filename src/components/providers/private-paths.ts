const PRIVATE_PATHS = [
  "/consulta",
  "/activar",
  "/recuperar",
  "/lista-de-espera/oferta",
];

/** Screens whose address may carry a personal link; analytics never runs there. */
export const isPrivatePath = (path: string) =>
  PRIVATE_PATHS.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
