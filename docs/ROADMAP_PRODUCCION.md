# Roadmap a producción para doctores

Estado: líneas A–E implementadas e integradas en `feat/roadmap-produccion` (2026-12-23). Pendiente de pruebas manuales con PostgreSQL y Blob reales.

La base técnica ya cubre multi-tenant por clínica, expediente con notas firmadas
y enmiendas, auditoría, recetas anulables, consentimientos, reservas en
transacciones `Serializable`, recordatorios por outbox, agente de voz, portal de
pacientes por invitación y Stripe para la suscripción. Lo que falta es la
operación diaria de un consultorio en México.

## Huecos detectados

1. **Agenda.** `Schedule` tenía `@@unique([doctorId, dayOfWeek])`: un solo bloque
   por día. No hay hora de comida, turno partido, dos consultorios el mismo día,
   bloqueos, vacaciones, días festivos ni tiempo entre citas. Un doctor de
   vacaciones sigue recibiendo citas por web y por voz.
2. **Receta.** `ClinicalPrescription` existe, pero el único PDF es el expediente
   completo. Falta una receta imprimible con los datos que pide el Reglamento de
   Insumos para la Salud (art. 28–29): nombre, cédula, institución que expidió el
   título, especialidad y su cédula, domicilio, fecha, datos del paciente y firma.
   Tampoco hay órdenes de estudios ni referencias.
3. **Cédula sin verificar.** El registro acepta cualquier texto y el perfil se
   publica en `/doctores` con reservas activas.
4. **Cobros.** No hay registro de pago por cita, corte del día ni reporte de
   ingresos. `Service.price` es `Float`.
5. **CFDI a pacientes.** No hay facturación de honorarios.
6. **NOM-004.** No hay historia clínica elaborada por el médico, el diagnóstico
   no se codifica en CIE-10 y el consentimiento informado solo es un archivo.
7. **Operación.** No hay crons configurados, ni monitoreo de errores, ni runbook;
   las rutas `db:push` y `migrate deploy` divergen (ver
   `docs/ARQUITECTURA_SEGUIMIENTO_CLINICO.md`).
8. **Adopción.** No se pueden importar pacientes, no hay feed de calendario, no
   hay plantillas de nota ni política de cancelación.

## Fases y responsables en esta rama

Cada línea de trabajo vive en su propia rama hija y se integra en
`feat/roadmap-produccion`. Cada una agrega su propia migración con el prefijo
de fecha indicado para que no choquen.

| Línea | Alcance | Prefijo de migración |
| --- | --- | --- |
| A. Operación y confianza | Crons programados (GitHub Actions; Vercel Hobby solo permite crons diarios), monitoreo de errores activable por variable de entorno, runbook en el README, verificación de cédula (estado + revisión manual) y perfiles no verificados fuera de `/doctores` y de la reserva pública | `20261223010000_*` |
| B. Agenda real | Varios bloques por día y por consultorio, bloqueos/vacaciones/días festivos, tiempo entre citas; disponibilidad respetada en reserva web, invitado, recepción y voz | `20261223020000_*` |
| C. Receta y documentos | Perfil profesional (universidad, cédula de especialidad, firma, membrete), PDF de receta y de orden de estudios/referencia | `20261223030000_*` |
| D. Cobros e importación | Pago por cita (método, monto en centavos), corte del día, reporte de ingresos simple, importación de pacientes por CSV | `20261223040000_*` |
| E. Expediente y adopción | Historia clínica NOM-004, diagnósticos CIE-10 (catálogo local acotado), plantillas de consentimiento con firma en pantalla, plantillas de nota, feed `.ics` por doctor, política de cancelación | `20261223050000_*` |

## Fuera de esta rama (requieren credenciales o decisiones externas)

- Timbrado CFDI con un PAC (Facturama/FacturAPI o el motor de Inerpy).
- Sincronización bidireccional con Google Calendar (OAuth).
- Anticipos en línea con Stripe Connect.
- Telemedicina.
- e.firma (SAT) en recetas y notas.
- Validación automática contra el Registro Nacional de Profesionistas (SEP).
- Respaldos/PITR y restauración de prueba en el proveedor de base de datos.
- Aviso de privacidad del doctor, flujo ARCO y contrato de encargado: requieren
  revisión legal antes de publicarse.

## Criterios de salida

- `pnpm typecheck`, `pnpm test` y `pnpm build` pasan.
- Cada migración aplica con `prisma migrate deploy` sobre una base limpia.
- Un doctor puede: definir turno partido en dos consultorios, bloquear sus
  vacaciones y ver que la reserva pública y la voz no ofrecen esos horarios;
  imprimir una receta válida; registrar el cobro de una consulta y ver el corte
  del día; importar su lista de pacientes.

## Bloqueadores resueltos

- **Next.js** se actualizó de 16.4.3 a 16.4.6, que corrige los avisos de
  seguridad de 16.4.0–16.4.4. `next build` ya no se detiene con
  `SecurityFatalError`.
- **Deriva de `db push`.** La migración `20261223000000_reconcile_db_push_drift`
  crea lo que nunca se migró (portal de pacientes, recetas, agente de voz,
  administradores de agenda y varias columnas). Cada sentencia es idempotente.
  Se probó en dos escenarios: una base limpia y una base como la de producción
  (migraciones de `main` más el esquema de `main` aplicado encima). En ambos,
  `migrate deploy` termina y `migrate diff` no muestra diferencias contra
  `schema.prisma`.

## Pendiente antes de producción

- Agregar en GitHub los secretos `APP_URL` y `CRON_SECRET` para que corran los
  crons, y el mismo `CRON_SECRET` en Vercel.

- Pruebas manuales con PostgreSQL y Blob reales por línea: ver los reportes en
  los mensajes de commit y en `docs/ROADMAP_LINEA_E.md`.
- Respaldo de la base de producción antes del primer `migrate deploy` de esta
  rama.
