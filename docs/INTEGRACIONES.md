# Dopilot — integraciones y tareas programadas

## Estado real

La UI de Workspace permite crear un consultorio, abrir Checkout, abrir el portal y consultar el estado de la suscripción. Estas operaciones usan tRPC y su contrato `result/error/status/message`. Sólo los callbacks externos y el dispatcher programado tienen rutas HTTP.

Sent tiene SDK real, cola durable, leases, reintentos acotados, identificadores de proveedor, webhook HMAC y seguimiento de entregas. La prueba disponible en Workspace usa **siempre sandbox** y el teléfono del propietario; no se han conectado todavía las recetas automáticas a pacientes.

No se ha verificado un pago real, una entrega real ni el flujo contra la base de datos de producción. Las pruebas automatizadas usan dobles de prueba, no cuentas externas.

## 1. Esquema

Aplica las migraciones versionadas con `pnpm db:migrate`. Para una base creada con `db:push`, sigue la [reconciliación del runbook](../readme.md#reconciliar-una-base-creada-con-dbpush) antes del primer despliegue.

Las suscripciones nuevas se crean `PAUSED`; no se convierten en activas desde el navegador ni por una URL de retorno. Los registros existentes conservan su estado.

## 2. Variables en Vercel

Copia los nombres de `.env.example` a Settings → Environment Variables. Configura valores independientes para Development/Preview/Production. Nunca mezcles claves test con precios live. `APP_URL` debe ser el dominio HTTPS canónico en producción. No hay claves públicas necesarias para Checkout alojado.

## 3. Stripe

1. Crea el precio Pro mensual de **800 MXN** (`unit_amount=80000`, sin medición por uso). Incluye 150 MXN de crédito de mensajería en el catálogo comercial de Dopilot.
2. Configura `STRIPE_SECRET_KEY`, `STRIPE_PRICE_PRO` y `APP_URL`.
3. Configura los precios Enterprise y Custom sólo cuando tengas las condiciones del contrato. Los campos vacíos generan un error recuperable, no un precio ficticio. Este primer adaptador admite precios fijos mensuales en MXN; no admite cantidades por asiento ni tarifas escalonadas.
4. Registra `https://TU_DOMINIO/api/integrations/stripe/webhook` para `customer.subscription.created`, `customer.subscription.updated` y `customer.subscription.deleted`. Usa eventos snapshot. Guarda su secreto en `STRIPE_WEBHOOK_SECRET`.
5. Habilita el portal para facturas, método de pago y cancelación. Mantén deshabilitada la modificación de plan/cantidad: el downgrade exige validar doctores y ubicaciones, y el portal no pasa por esa comprobación de Dopilot.
6. En Workspace, crea el consultorio si aún no existe, elige el plan y abre Checkout. El webhook firmado sincroniza el estado. «Actualizar estado» consulta la base; no fuerza la activación.

Checkout y webhooks comparten un lease por suscripción. Se reutiliza Checkout abierto, se usan claves idempotentes para crear cliente/sesión y se deduplican eventos aplicados en una transacción. El webhook obtiene el estado actual de Stripe para no confiar en el orden de entrega. Los errores de procesamiento responden 503 para permitir reintento.

El crédito de 150 MXN es una regla comercial; **todavía no se descuentan costos reales de Sent ni se factura automáticamente el excedente**. No cobres excedentes basados en cantidad de mensajes o estimaciones: falta reconciliar costos reales, moneda, periodo y factura. El soporte/desarrollo personalizado de Custom es un beneficio contractual, no una funcionalidad automatizada.

Referencias: [Checkout](https://docs.stripe.com/api/checkout/sessions/create), [webhooks](https://docs.stripe.com/webhooks), [estados de suscripción](https://docs.stripe.com/billing/subscriptions/webhooks).

## 4. Sent

1. Mientras se aprueba la plantilla, conserva `SENT_ENABLED=false` y `SENT_SANDBOX=true`.
2. Configura `SENT_API_KEY`. Con una clave de organización configura además `SENT_PROFILE_ID`; con una clave de perfil puede omitirse.
3. Configura `SENT_TEST_TEMPLATE` con el nombre exacto de una plantilla que reciba el parámetro `name`. No se inventa ni aprueba una plantilla desde Dopilot.
4. Para citas, configura `SENT_APPOINTMENT_REMINDER_TEMPLATE` con el nombre exacto de la plantilla aprobada que acepte `patient_name`, `doctor_name`, `appointment_date` y `appointment_time`. Altas/reagendados crean hasta dos avisos (24 h y 2 h antes). Para fechas límite de seguimiento, configura por separado `SENT_FOLLOW_UP_REMINDER_TEMPLATE` con una plantilla aprobada que acepte `patient_name`, `clinic_name` y `due_date`; crea un aviso hasta 24 h antes (o al activar el consentimiento si falta menos tiempo). Cada propósito requiere consentimiento explícito independiente por canal. Los recordatorios de seguimiento nunca envían título, tipo ni detalles clínicos de la tarea. Ambos flujos validan teléfono mexicano o E.164 y horario local 09:00–19:00, caducan al llegar primero su fecha límite, el cierre de horario o 30 minutos tras programarse y se descartan si el scheduler corre tarde. Citas y tareas completadas/canceladas invalidan sus avisos pendientes; la baja sólo afecta el propósito y canal revocados. Si una plantilla queda vacía, su flujo no encola mensajes.
5. Registra `https://TU_DOMINIO/api/integrations/sent/webhook` para los eventos de estado de mensaje. Configura `SENT_WEBHOOK_SECRET`. Se comprueba HMAC sobre el body original y tolerancia de cinco minutos.
6. Configura el secreto y verifica la ejecución de [los crons de producción](#5-crons-de-producción).
7. Activa `SENT_ENABLED=true` **manteniendo sandbox**. Guarda tu teléfono propio con prefijo de país y prueba desde Workspace. El dispatcher procesa hasta cuatro mensajes por ejecución. Consulta «Actualizar» para ver estados e intentos.

Los registros de prueba siguen siendo sandbox aunque después cambies la variable global. Una aceptación por la API no significa entrega: la tabla lo etiqueta como «Aceptado». Los callbacks actualizan entregado/leído y no retroceden esos estados por eventos tardíos. Rechazos `FAILED`, `FILTERED` o `BLOCKED` son terminales. La clave enviada se normaliza a SHA-256, compatible con la restricción de Sent.

Después de cinco intentos o fuera de la ventana segura de idempotencia (23 horas desde creación, si hubo un intento), el registro queda para revisión, no se reenvía con una clave nueva. No existe reenvío masivo de dead-letter. Si una función se interrumpe, el siguiente dispatcher recupera el lease vencido. Si un callback llega antes de persistir el ID del envío, se responde 503 para reintento.

El inbox conserva sólo identificador y estado, no el texto completo del proveedor ni datos clínicos. No se procesan todavía comandos entrantes de confirmación/cancelación.

Referencias: [SDK](https://docs.sent.dm/sdks/typescript), [firma de webhooks](https://docs.sent.dm/build/signature-verification), [eventos](https://docs.sent.dm/start/webhooks/event-types).

## 5. Crons de producción

El proyecto está en Vercel Hobby, que solo permite crons diarios, así que las tareas frecuentes corren desde GitHub Actions ([`.github/workflows/cron.yml`](../.github/workflows/cron.yml)) y no desde `vercel.json`. Agregar en `vercel.json` un cron más frecuente que diario hace fallar todos los despliegues en Hobby. Las expresiones se interpretan en UTC y GitHub puede retrasar unos minutos las ejecuciones programadas.

| Solicitud GET | Expresión | Trabajo |
| --- | --- | --- |
| `/api/cron/messages` | `*/5 * * * *` | Procesa hasta cuatro mensajes de la cola cuando Sent está habilitado. |
| `/api/cron/notifications` | `7,22,37,52 * * * *` | Genera avisos internos idempotentes de seguimiento vencido. |

Configura `CRON_SECRET` en las variables de Production de Vercel con un valor aleatorio de al menos 32 caracteres y vuelve a desplegar. En GitHub, agrega los secretos del repositorio `CRON_SECRET` (el mismo valor) y `APP_URL` (origen HTTPS público, sin barra final). Sin ambos secretos el workflow no llama a nada. El workflow envía `Authorization: Bearer <CRON_SECRET>`; una credencial ausente o incorrecta devuelve `401` y la ejecución queda en rojo en **Actions → Production crons**, donde también se puede lanzar a mano. Un `503` indica que la tarea no terminó o que le faltan credenciales. Para comprobar en local o en un entorno de pruebas, sigue los comandos del [runbook](../readme.md#crons).

Los avisos de seguimiento se guardan en la bandeja de Dopilot. La entrega por SMS o WhatsApp se rige por la configuración de Sent y sus consentimientos.

## Pendiente antes de habilitar automatizaciones a pacientes

- Completar recepción/validación de ambas plantillas con Sent sandbox y verificar el scheduler; consentimientos independientes por propósito/canal, baja persistente, horario local de silencio, cancelación de avisos obsoletos e idempotencia ya están implementados para citas y seguimientos.
- Avisos de reserva, recuperación de pacientes y solicitud de reseña; comandos entrantes de confirmación/cancelación auditados.
- Perfil/plantillas por workspace y autorización comercial de mensajería.
- Contabilidad/reconciliación de costos reales, crédito incluido y cobro idempotente de excedentes.
- Prueba de integración con Stripe test y Sent sandbox después de configurar variables y aplicar el esquema.
- E2E autenticado y revisión visual móvil de las nuevas pantallas contra datos de prueba.

Vapi tiene ahora solicitudes de línea por doctor, un webhook autenticado y tres tools de consulta. Su alta operativa, límites y pasos pendientes para CRUD telefónico están en [VAPI_VOZ.md](./VAPI_VOZ.md).

## Google Calendar por médico

1. Habilita **Google Calendar API** en el proyecto de Google Cloud. Configura la pantalla de consentimiento en Google Auth Platform con nombre Dopilot, correo de soporte, dominio y política de privacidad. Elige **Internal** si todos los médicos pertenecen a la misma organización de Google Workspace. Para cuentas externas, agrega usuarios de prueba y prepara la publicación y la verificación que Google indique para los permisos solicitados. Los refresh tokens de una app externa en modo Testing con acceso a Calendar caducan después de siete días. [Guía OAuth para servidores web](https://developers.google.com/identity/protocols/oauth2/web-server)
2. Registra un cliente OAuth de tipo **Aplicación web**. En URI de redireccionamiento autorizado registra exactamente `${APP_URL}/api/integrations/google-calendar/callback`. Usa un origen HTTPS público sin barra final en producción. Configura `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_CALENDAR_TOKEN_KEY` en el servidor. Genera 32 bytes aleatorios en hexadecimal con `openssl rand -hex 32` y conserva la llave entre despliegues. Cambiarla invalida el cifrado de las conexiones existentes y requiere volver a autorizarlas.
3. Registra `openid` y `https://www.googleapis.com/auth/userinfo.email` para identificar la cuenta, `https://www.googleapis.com/auth/calendar.events` para leer y escribir eventos, `https://www.googleapis.com/auth/calendar.freebusy` para el alcance de disponibilidad y `https://www.googleapis.com/auth/calendar.calendarlist.readonly` para el selector. El importador usa `events.list` para distinguir eventos de Dopilot incluso si se traslapan con eventos externos. Los calendarios de origen requieren al menos permiso de lectura de eventos y el destino requiere escritura. [Permisos de Calendar](https://developers.google.com/workspace/calendar/api/auth) · [Sincronización incremental](https://developers.google.com/workspace/calendar/api/guides/sync)
4. Aplica `20261224020000_google_calendar` con `pnpm db:migrate`. Configura los secretos de los [crons de producción](#5-crons-de-producción). El workflow llama a `GET /api/cron/calendar-sync` con `Authorization: Bearer <CRON_SECRET>` cada cinco minutos. Google Calendar usa consultas periódicas y prescinde de webhooks.
5. Desde **Perfil → Google Calendar**, conecta la cuenta y elige dónde enviar citas y qué calendarios deben bloquear horarios. Las citas existentes pendientes o confirmadas se encolan al elegir destino. El cron guarda únicamente IDs técnicos e intervalos ocupados de los eventos leídos. Los eventos enviados incluyen iniciales del paciente, consultorio, hora y enlace al dashboard autenticado.

La disponibilidad usa la última copia de los próximos 60 días. La ventana se reconstruye diariamente y también cuando Google invalida el cursor de un calendario. Puede haber demora hasta que corra el cron. Si la autorización se revoca o vence, el perfil pide reautorizar y los bloqueos ya sincronizados se conservan hasta vencer o desconectar. Desconectar revoca el token y retira los bloqueos locales. Los eventos ya enviados permanecen en Google. Si se vuelve a conectar la misma cuenta, Dopilot reutiliza los vínculos de eventos para reconciliar cambios pendientes al volver a elegir destino. La integración se oculta si faltan variables o en modo demo.

### Prueba manual de Google Calendar

1. En un entorno con las variables y una cuenta de prueba, conecta desde el perfil. Selecciona un destino escribible y uno o más calendarios de origen. Confirma que aparezcan el correo y la última sincronización después de ejecutar `Production crons`.
2. Crea, confirma y reagenda una cita de prueba. Ejecuta el cron tras cada cambio y confirma que Google muestra un solo evento con el nuevo horario y el enlace a esa cita. Cancela, ejecuta otro ciclo y verifica que el evento desaparezca. Para ejecutar ciclos seguidos, espera cuatro minutos entre llamadas o ajusta `nextSyncAt` en la base de pruebas.
3. Crea un evento ocupado externo dentro de 60 días. Después del siguiente ciclo verifica que el horario ya no se ofrezca por web, invitado, recepción ni voz. Comprueba que un evento libre o una cita exportada por Dopilot no genera un bloqueo externo. Elimina el evento externo y comprueba que el horario se libera tras el siguiente ciclo.
4. Revoca el permiso desde la cuenta de Google y ejecuta otro ciclo. Comprueba el aviso de reautorización. Desconecta y confirma que se eliminan los bloqueos de Google. En otro despliegue sin las tres variables de Google Calendar, comprueba que desaparece la tarjeta.
