# Línea G · Google Calendar

La integración se administra desde **Perfil → Google Calendar** en el consultorio del médico. Conserva el feed iCalendar de solo lectura.

| Componente | Implementación |
| --- | --- |
| Conexión por médico | `GoogleCalendarConnection` guarda cuenta, destino y refresh token cifrado con AES-256-GCM. Las rutas OAuth `connect` y `callback` usan PKCE S256, estado firmado y una cookie de intento con caducidad. |
| Docallia → Google | `GoogleCalendarJob` encola cambios de `Appointment` mediante un trigger transaccional. `GoogleCalendarEventLink` conserva un ID estable para reintentos y reconciliación. El cron actualiza, elimina y reintenta con backoff. |
| Google → Docallia | `GoogleCalendarSource` guarda un cursor por calendario. `GoogleCalendarBusyBlock` guarda intervalos ocupados por doctor y origen. El cron refresca una ventana móvil de 60 días y resuelve HTTP 410 con una carga completa. |
| Disponibilidad | `getDoctorAvailability` agrega los intervalos externos al cálculo de agenda para web, invitado, recepción y voz. El directorio público aplica los mismos bloqueos al calcular el siguiente horario. |
| Perfil | `GoogleCalendarCard` y el router tRPC `googleCalendar` muestran cuenta, estado, última sincronización y selección de calendarios. Desconectar revoca el acceso y retira los bloqueos externos. |

Migración aditiva `20261224020000_google_calendar`. En producción se necesita habilitar Calendar API, publicar la pantalla de consentimiento según la audiencia, registrar el callback `${APP_URL}/api/integrations/google-calendar/callback`, configurar `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALENDAR_TOKEN_KEY` y habilitar el cron con `CRON_SECRET`. La configuración y prueba paso a paso están en [Integraciones](./INTEGRACIONES.md#google-calendar-por-médico).

## Verificación

- `pnpm db:generate` generó Prisma Client 7.10.0.
- `pnpm typecheck` terminó sin errores.
- `pnpm test` pasó 241 pruebas en 59 archivos.
- `pnpm lint` terminó con cero errores y una advertencia preexistente por `clientPayload` en `src/app/api/avatar-upload/route.ts`.
- `SKIP_ENV_VALIDATION=true pnpm build` compiló con Next.js 16.4.6 y generó las 48 páginas.
- PGlite aplicó las 20 migraciones en una base vacía. `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` devolvió `No difference detected`.
- La prueba de humo con PGlite y un Google simulado ejercitó el trigger, la configuración, el envío y eliminación, la lectura incremental, la consulta de disponibilidad, el cron y la limpieza al desconectar.

Queda pendiente recorrer el flujo OAuth y la sincronización en un entorno con una cuenta de prueba real tras la configuración de Google Cloud. El desfase depende del cron. Después de reconectar a la misma cuenta, seleccionar un destino activa la reconciliación de vínculos conservados.

## Integración con las demás líneas

- Al resolver conflictos en `prisma/schema.prisma`, conserva los cinco modelos de Calendar y las dos relaciones nuevas de `Doctor`. Conserva la migración propia con su prefijo y genera el cliente tras integrar todas las líneas.
- En `src/env.js`, `.env.example`, `docs/INTEGRACIONES.md` y `src/server/api/root.ts`, conserva las entradas aditivas de cada integración. El workflow de crons y el perfil agregan un paso y una tarjeta, respectivamente.
- El trigger cubre escrituras de citas hechas por otros routers o líneas. La única dependencia para aplicar los bloqueos al reservar o reagendar es pasar por la disponibilidad compartida.
