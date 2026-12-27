# Línea I · Telemedicina

## Entrega

- `Service.modality` y `Appointment.modality` admiten `PRESENCIAL` y `VIDEO`. La cita conserva la modalidad reservada aunque se edite el servicio. Disponibilidad web, recepción y voz usan las reglas compartidas de agenda. Las citas por video se guardan sin ubicación física.
- `src/server/integrations/video/` integra Daily REST detrás de `VideoProvider`. La sala privada se crea al entrar, admite hasta dos participantes y usa tokens por rol. El acceso abre diez minutos antes y expira quince minutos después del fin programado. El adaptador deshabilita grabación y autotranscripción.
- `/consulta/[appointmentId]` incluye prueba de cámara y micrófono, sala de espera y Daily Prebuilt. La política de marcos, cámara y micrófono se extiende a Daily en esa ruta. El médico abre la sala desde la agenda y registra la llegada para usar el mismo expediente, formulario de nota, receta y órdenes de la consulta presencial.
- `TeleconsultationConsent` conserva texto, versión, fecha y origen de la aceptación por cita. La operación genera un registro de auditoría clínica. Las recetas firmadas siguen disponibles en el historial del paciente, incluida la receta de una cita de video completada que el paciente invitado vinculó a su cuenta.
- Confirmaciones y recordatorios generan el enlace firmado al despachar. El feed `.ics` contiene el enlace de acceso autenticado del médico en Docallia. Vapi devuelve la modalidad e indica que se anuncie si es por video.

## Esquema y operación

Aplica `prisma/migrations/20261224040000_telemedicine/migration.sql` con `prisma migrate deploy` y regenera el cliente. La migración agrega el enum `ServiceModality`, las columnas de modalidad, el identificador de la sala abierta y la tabla `TeleconsultationConsent`. Los registros previos adquieren `PRESENCIAL` por default.

Configura `DAILY_API_KEY`, `APP_URL` con HTTPS y un `AUTH_SECRET` estable. Las variables opcionales `SENT_VIDEO_CONFIRMATION_TEMPLATE` y `SENT_VIDEO_REMINDER_TEMPLATE` habilitan los mensajes en los canales consentidos. Daily opera por REST y Prebuilt. Para mensajería se reaprovechan Sent, su callback de estado y el cron existente. Las instrucciones de configuración y la prueba manual con dos perfiles están en [Integraciones](./INTEGRACIONES.md#teleconsulta-con-daily).

Los enlaces del paciente deben conservar su fragmento al pasar por el proveedor de mensajes. La ventana se vuelve a comprobar al entrar. Un token de Daily ya entregado conserva su caducidad original aun si Docallia cambia la cita.

## Verificación de la entrega inicial

| Validación | Resultado |
| --- | --- |
| `pnpm db:generate` | Cliente Prisma 7.10.0 generado |
| `pnpm typecheck` | Código de salida 0 |
| `pnpm test` | 61 archivos y 240 pruebas pasaron |
| `pnpm lint` | Código de salida 0, con advertencia existente de `clientPayload` en `src/app/api/avatar-upload/route.ts` |
| `pnpm build` con `SKIP_ENV_VALIDATION=true` | Compilación, TypeScript y generación de 45 páginas completadas |
| `prisma migrate deploy` y `migrate diff --exit-code` | 20 migraciones aplicadas en PGlite, sin diferencias |
| HTTP local y PGlite | Oferta con y sin llave simulada, horario de video sin sede, ausencia de horario presencial en el mismo bloque, reserva persistida con ubicación nula por el flujo de dominio de invitado y cabeceras de Daily limitadas a `/consulta` |

El intento de reserva pública en el servidor de producción local devolvió 503 por el limitador existente de Upstash sin configurar. El flujo de dominio se verificó con PGlite. Queda pendiente comprobar una llamada con dos navegadores y credenciales de Daily, la entrega en Sent y el anuncio de Vapi en un entorno configurado.

## Integración de ramas

Los cruces previstos son `prisma/schema.prisma`, `src/env.js`, `.env.example`, `docs/INTEGRACIONES.md`, `src/server/api/root.ts` y los routers de citas, disponibilidad y expediente. Conserva los prefijos de migración y los ganchos de modalidad al resolver cambios de cobros, calendarios, lista de espera y firma. El componente de ficha se movió a `src/components/clinical/clinical-patient-view.tsx` para que Docallia lo reutilice junto al video. Si otra línea modifica la ficha, aplica sus cambios al componente compartido.

## Integración con las líneas F y G

| Conflicto | Resolución |
| --- | --- |
| `.env.example` | Se conservaron las variables de Daily, las plantillas de video y la configuración de Stripe Connect y Google Calendar. |
| `docs/INTEGRACIONES.md` | Se conservaron los tres flujos de configuración y se documentó el acceso autenticado desde Google Calendar. |
| `prisma/schema.prisma` | Se conservaron las retenciones, los campos de anticipo, `ClinicPaymentAccount`, `AppointmentPayment.source`, los modelos `GoogleCalendar*` y los campos y modelos de teleconsulta. |
| `doctor-agenda.tsx` | Las filas conservan modalidad, pago en línea y reembolso pendiente. |
| `root.ts` | Quedaron registrados los routers de telemedicina, Stripe Connect y Google Calendar. |
| `service.ts` | La actualización de modalidad conserva la validación del anticipo y la comprobación de concurrencia al editar el precio. |
| `doctor-availability.ts` | Se filtran las retenciones vencidas y se aplican los bloques ocupados de Google también a los horarios de video sin sede. |
| `guest-booking.ts` | La reserva escribe modalidad, ubicación nula para video y retención de anticipo cuando corresponde. El webhook vuelve a validar según la modalidad al procesar el pago. |

En Google Calendar se usa `/consulta/[appointmentId]`, con autenticación de Docallia y autorización por cita. Los enlaces firmados de invitado siguen en Sent. Las pruebas cubren el pago de una consulta por video sin ubicación, el bloqueo de disponibilidad por Google y el enlace de acceso en el evento.
