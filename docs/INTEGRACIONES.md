# Docallia — integraciones y tareas programadas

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

1. Crea precios mensuales recurrentes en MXN: Básico $800 (`unit_amount=80000`), Agentic IA $1,200 (`120000`), Enterprise $2,500 (`250000`) y doctor adicional $400 (`40000`).
2. Configura `STRIPE_SECRET_KEY`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_AGENTIC`, `STRIPE_PRICE_ENTERPRISE`, `STRIPE_PRICE_ENTERPRISE_DOCTOR` y `APP_URL`. En test y live se usan IDs y claves distintos.
3. Enterprise incluye 3 doctores y permite sumar hasta 97 doctores adicionales en Checkout. Custom conserva precio por contrato y el campo vacío genera un error recuperable.
4. Registra `https://TU_DOMINIO/api/integrations/stripe/webhook` para `customer.subscription.created`, `customer.subscription.updated` y `customer.subscription.deleted`. Usa eventos snapshot. Guarda su secreto en `STRIPE_WEBHOOK_SECRET`.
5. Habilita el portal para facturas, método de pago y cancelación. Mantén deshabilitada la modificación de plan/cantidad: el downgrade exige validar doctores y ubicaciones, y el portal no pasa por esa comprobación de Docallia.
6. En Workspace, crea el consultorio si aún no existe, elige el plan y abre Checkout. El webhook firmado sincroniza el estado. «Actualizar estado» consulta la base; no fuerza la activación.

El catálogo cobra $800 MXN/mes por Básico y $1,200 MXN/mes por Agentic IA. Enterprise cuesta $2,500 MXN/mes e incluye 3 doctores; cada doctor adicional cuesta $400 MXN/mes. Configura `STRIPE_PRICE_PRO` (80000 centavos), `STRIPE_PRICE_AGENTIC` (120000), `STRIPE_PRICE_ENTERPRISE` (250000) y `STRIPE_PRICE_ENTERPRISE_DOCTOR` (40000) con precios recurrentes mensuales en MXN. El plan Agentic IA habilita la licencia del asistente después de confirmar la suscripción por webhook. No incluye llamadas ilimitadas; antes de ofrecerlo en producción, fija un tope de uso o una política de consumo adicional para proteger el margen. Custom conserva precio por contrato.

Checkout y webhooks comparten un lease por suscripción. Se reutiliza Checkout abierto, se usan claves idempotentes para crear cliente/sesión y se deduplican eventos aplicados en una transacción. El webhook obtiene el estado actual de Stripe para no confiar en el orden de entrega. Los errores de procesamiento responden 503 para permitir reintento.

El crédito de 150 MXN es una regla comercial; **todavía no se descuentan costos reales de Sent ni se factura automáticamente el excedente**. No cobres excedentes basados en cantidad de mensajes o estimaciones: falta reconciliar costos reales, moneda, periodo y factura. El soporte/desarrollo personalizado de Custom es un beneficio contractual, no una funcionalidad automatizada.

Referencias: [Checkout](https://docs.stripe.com/api/checkout/sessions/create), [webhooks](https://docs.stripe.com/webhooks), [estados de suscripción](https://docs.stripe.com/billing/subscriptions/webhooks).

## 4. Sent

1. Mientras se aprueba la plantilla, conserva `SENT_ENABLED=false` y `SENT_SANDBOX=true`.
2. Configura `SENT_API_KEY`. Con una clave de organización configura además `SENT_PROFILE_ID`; con una clave de perfil puede omitirse.
3. Configura `SENT_TEST_TEMPLATE` con el nombre exacto de una plantilla que reciba el parámetro `name`. No se inventa ni aprueba una plantilla desde Docallia.
4. Para citas, configura `SENT_APPOINTMENT_REMINDER_TEMPLATE` con el nombre exacto de la plantilla aprobada que acepte `patient_name`, `doctor_name`, `appointment_date` y `appointment_time`. Altas/reagendados crean hasta dos avisos (24 h y 2 h antes). Para fechas límite de seguimiento, configura por separado `SENT_FOLLOW_UP_REMINDER_TEMPLATE` con una plantilla aprobada que acepte `patient_name`, `clinic_name` y `due_date`; crea un aviso hasta 24 h antes (o al activar el consentimiento si falta menos tiempo). Cada propósito requiere consentimiento explícito independiente por canal. Los recordatorios de seguimiento nunca envían título, tipo ni detalles clínicos de la tarea. Ambos flujos validan teléfono mexicano o E.164 y horario local 09:00–19:00, caducan al llegar primero su fecha límite, el cierre de horario o 30 minutos tras programarse y se descartan si el scheduler corre tarde. Citas y tareas completadas/canceladas invalidan sus avisos pendientes; la baja sólo afecta el propósito y canal revocados. Si una plantilla queda vacía, su flujo no encola mensajes.
   - `SENT_BOOKING_RECEIVED_TEMPLATE` avisa «recibimos tu solicitud» al guardar una reserva pública, o una hecha por el consultorio con consentimiento. El texto no debe decir que la cita está confirmada. Acepta las mismas variables que `SENT_APPOINTMENT_CONFIRMATION_TEMPLATE`: `patient_name`, `doctor_name`, `clinic_name`, `appointment_date`, `appointment_time`, `contact_phone`, `location_name`, `location_address`, `location_directions`, `location_maps_url` y `privacy_notice_url`. En citas por video `location_name` es «Consulta por video», la dirección va vacía y no se incluye el enlace, que llega con la confirmación.
   - Con anticipo en línea, el aviso se encola cuando Stripe confirma el pago. Si `autoConfirm` confirma la cita en ese momento, sólo se envía la confirmación.
   - Ambos avisos requieren el consentimiento `APPOINTMENT_CONFIRMATION`, un teléfono de contacto del doctor y que las confirmaciones estén activas en Consultorio. Si no se encola, o Sent está en sandbox, la pantalla de reserva no promete un mensaje.
   - Quien reserva sin cuenta escribe nombre, correo y teléfono, y debe aceptar los mensajes de WhatsApp de su cita. El correo se guarda como contacto de la ficha y no abre una cuenta.
5. Registra `https://TU_DOMINIO/api/integrations/sent/webhook` para los eventos de estado de mensaje. Configura `SENT_WEBHOOK_SECRET`. Se comprueba HMAC sobre el body original y tolerancia de cinco minutos.
6. Configura el secreto y verifica la ejecución de [los crons de producción](#5-crons-de-producción).
7. Activa `SENT_ENABLED=true` **manteniendo sandbox**. Guarda tu teléfono propio con prefijo de país y prueba desde Workspace. El dispatcher procesa hasta cuatro mensajes por ejecución. Consulta «Actualizar» para ver estados e intentos.

Los registros de prueba siguen siendo sandbox aunque después cambies la variable global. Una aceptación por la API no significa entrega: la tabla lo etiqueta como «Aceptado». Los callbacks actualizan entregado/leído y no retroceden esos estados por eventos tardíos. Rechazos `FAILED`, `FILTERED` o `BLOCKED` son terminales. La clave enviada se normaliza a SHA-256, compatible con la restricción de Sent.

Después de cinco intentos o fuera de la ventana segura de idempotencia (23 horas desde creación, si hubo un intento), el registro queda para revisión, no se reenvía con una clave nueva. No existe reenvío masivo de dead-letter. Si una función se interrumpe, el siguiente dispatcher recupera el lease vencido. Si un callback llega antes de persistir el ID del envío, se responde 503 para reintento.

El inbox conserva sólo identificador y estado, no el texto completo del proveedor ni datos clínicos. No se procesan todavía comandos entrantes de confirmación/cancelación.

Referencias: [SDK](https://docs.sent.dm/sdks/typescript), [firma de webhooks](https://docs.sent.dm/build/signature-verification), [eventos](https://docs.sent.dm/start/webhooks/event-types).

## 5. Crons de producción

El proyecto está en Vercel Hobby, que solo permite crons diarios, así que las tareas frecuentes corren desde GitHub Actions ([`.github/workflows/cron.yml`](../.github/workflows/cron.yml)) y no desde `vercel.json`. Agregar en `vercel.json` un cron más frecuente que diario hace fallar todos los despliegues en Hobby. Las expresiones se interpretan en UTC y GitHub puede retrasar unos minutos las ejecuciones programadas.

| Solicitud GET             | Expresión            | Trabajo                                                               |
| ------------------------- | -------------------- | --------------------------------------------------------------------- |
| `/api/cron/messages`      | `*/5 * * * *`        | Procesa hasta cuatro mensajes de la cola cuando Sent está habilitado. |
| `/api/cron/notifications` | `7,22,37,52 * * * *` | Genera avisos internos idempotentes de seguimiento vencido.           |

Configura `CRON_SECRET` en las variables de Production de Vercel con un valor aleatorio de al menos 32 caracteres y vuelve a desplegar. En GitHub, agrega los secretos del repositorio `CRON_SECRET` (el mismo valor) y `APP_URL` (origen HTTPS público, sin barra final). Sin ambos secretos el workflow no llama a nada. El workflow envía `Authorization: Bearer <CRON_SECRET>`; una credencial ausente o incorrecta devuelve `401` y la ejecución queda en rojo en **Actions → Production crons**, donde también se puede lanzar a mano. Un `503` indica que la tarea no terminó o que le faltan credenciales. Para comprobar en local o en un entorno de pruebas, sigue los comandos del [runbook](../readme.md#crons).

Los avisos de seguimiento se guardan en la bandeja de Docallia. La entrega por SMS o WhatsApp se rige por la configuración de Sent y sus consentimientos.

## Pendiente antes de habilitar automatizaciones a pacientes

- Completar recepción/validación de ambas plantillas con Sent sandbox y verificar el scheduler; consentimientos independientes por propósito/canal, baja persistente, horario local de silencio, cancelación de avisos obsoletos e idempotencia ya están implementados para citas y seguimientos.
- Avisos de reserva, recuperación de pacientes y solicitud de reseña; comandos entrantes de confirmación/cancelación auditados.
- Perfil/plantillas por workspace y autorización comercial de mensajería.
- Contabilidad/reconciliación de costos reales, crédito incluido y cobro idempotente de excedentes.
- Prueba de integración con Stripe test y Sent sandbox después de configurar variables y aplicar el esquema.
- E2E autenticado y revisión visual móvil de las nuevas pantallas contra datos de prueba.

Vapi tiene ahora solicitudes de línea por doctor, un webhook autenticado y tres tools de consulta. Su alta operativa, límites y pasos pendientes para CRUD telefónico están en [VAPI_VOZ.md](./VAPI_VOZ.md).

## Teleconsulta con Daily

Crea un dominio de Daily para el entorno y guarda su llave en `DAILY_API_KEY` como variable de servidor. Usa un dominio dedicado con grabación y transcripción deshabilitadas. Configura `APP_URL` con el origen HTTPS público de Docallia y conserva un `AUTH_SECRET` estable para firmar enlaces de pacientes. Daily se usa por REST y Prebuilt. Este flujo prescinde de webhooks y callbacks de Daily.

Con Sent habilitado, configura `SENT_VIDEO_CONFIRMATION_TEMPLATE` con una plantilla de WhatsApp que acepte `patient_name`, `doctor_name`, `clinic_name`, `appointment_date`, `appointment_time`, `contact_phone` y `video_url`. Configura `SENT_VIDEO_REMINDER_TEMPLATE` con una plantilla por los canales que uses (SMS o WhatsApp) que acepte `patient_name`, `doctor_name`, `appointment_date`, `appointment_time` y `video_url`. Verifica que Sent conserve el fragmento del enlace al enviarlo. Sin estas plantillas, el acceso sigue disponible en el portal y la agenda. Si usas Vapi, actualiza las tools con `pnpm vapi:tools` para que el agente anuncie la modalidad.

El enlace firmado se genera al despachar el mensaje y concede acceso de paciente entre diez minutos antes del inicio y quince minutos después del fin programado. El feed `.ics` del médico incluye el enlace a Docallia y pide iniciar sesión. Si Google Calendar sincroniza una cita por video, describe el acceso con el mismo enlace de Docallia, válido para el paciente y el médico autenticados. Los enlaces firmados para invitados se envían mediante Sent. El acceso de Daily se otorga al entrar a una cita confirmada y se limita a esa sala y esa ventana. Si una cita cambia de estado, Docallia detiene la emisión de tokens. Un token de Daily previamente emitido sigue vigente hasta su vencimiento en Daily.

Prueba con dos perfiles de navegador y una cita cercana. Crea un servicio por video y un bloque sin sede, reserva desde el directorio y confirma desde la agenda. Abre la sala como médico y comprueba que el paciente puede probar cámara y micrófono, aceptar el consentimiento y entrar desde el portal o WhatsApp. Registra la llegada cuando ambas personas estén conectadas e inicia la atención. Firma la nota y emite una receta de prueba. Descárgala desde el historial del paciente. Repite sin la llave en un entorno de prueba y comprueba que los canales de reserva solo ofrecen servicios presenciales.

[Descargar la especificación de Daily REST](https://docs.daily.co/openapi.json) · [Daily Prebuilt](https://docs.daily.co/docs/prebuilt)

## Stripe Connect para anticipos

Habilita Connect en la cuenta de plataforma de Stripe y configura el registro
alojado para cuentas mexicanas con panel Express. Docallia comparte
`STRIPE_SECRET_KEY` con suscripciones. `APP_URL` debe apuntar al origen HTTPS
de Docallia. Agrega las variables opcionales:

- `STRIPE_CONNECT_WEBHOOK_SECRET` es el secreto del destino de eventos **de
  cuentas conectadas** en `/api/integrations/stripe/connect/webhook`. Suscribe
  `account.updated`, `checkout.session.completed`, `checkout.session.expired`
  y `charge.refunded`. Conserva el destino de suscripciones y su secreto.
- `STRIPE_CONNECT_APPLICATION_FEE_CENTS` fija la comisión por anticipo en
  centavos de MXN (predeterminado 0). Se limita por debajo del importe cobrado.
  Checkout crea cargos directos en la cuenta conectada. Las comisiones de
  procesamiento dependen de la configuración de Stripe de la plataforma.

Autoriza el origen de Docallia en Stripe si tu configuración lo solicita.
El Account Link devuelve a `/dashboard/workspace?stripeConnect=return`; un
enlace vencido vuelve a `/dashboard/workspace?stripeConnect=refresh` para
continuar el registro. Checkout devuelve al formulario
`/book-appointment/<doctorId>` con una referencia opaca del estado del pago.
Docallia muestra el pago tras reconciliar el webhook. Las rutas de retorno no
aceptan datos clínicos. Consulta
[Stripe Checkout para cargos directos](https://docs.stripe.com/connect/direct-charges?platform=web&ui=stripe-hosted)
y [panel Express](https://docs.stripe.com/connect/express-accounts).

El flujo requiere la clave, el origen y el secreto de Connect. En modo demo y
en clínicas sin cobros habilitados, se mantiene la reserva sin anticipo en
línea. La cuenta y los servicios se configuran en **Consultorio → Anticipos en
línea** como OWNER o ADMIN. Un monto fijo o porcentaje debe resultar en al
menos $10 MXN. El saldo se muestra en la reserva, y en Caja se separan los
cobros manuales de los anticipos en línea. Los pagos en línea se reportan
descontando reembolsos en el periodo del cobro original.

Mantén `APP_URL` y `CRON_SECRET` en el workflow **Production crons** y en el
servidor. El endpoint autenticado `/api/cron/stripe-connect` reintenta
reembolsos solicitados. Para un reembolso fallido que persista, revisa el cargo
en Stripe y concilia desde el Dashboard. El evento de Stripe anula el importe
reembolsado totalmente y actualiza el saldo en reembolsos parciales.

### Prueba manual en sandbox

1. Desde Consultorio, conecta una cuenta Express de prueba, verifica los
   indicadores de cobros y depósitos, y abre el panel Express. Habilita un
   anticipo fijo o porcentual para un servicio con precio.
2. Reserva desde el directorio como invitado y como paciente autenticado.
   Confirma el total, anticipo y saldo. Paga con una tarjeta de prueba. En
   Stripe verifica que el cargo pertenece a la cuenta conectada. Comprueba
   el estado según `autoConfirm` y la conciliación en Caja.
3. Deja una segunda sesión sin pagar. Intenta el mismo horario desde otro
   navegador antes y después de que expire. La retención dura aproximadamente
   31 minutos por el mínimo de Checkout. Repetir la entrega de los eventos
   en el destino de Stripe conserva un solo registro de cobro.
4. Cancela una cita pagada con suficiente aviso y otra dentro de la ventana.
   Revisa la primera devolución automática y usa **Reembolsar** en la segunda.
   Prueba también con las variables de Connect ausentes para validar la
   reserva y el cobro manual.

## Google Calendar por médico

1. Habilita **Google Calendar API** en el proyecto de Google Cloud. Configura la pantalla de consentimiento en Google Auth Platform con nombre Docallia, correo de soporte, dominio y política de privacidad. Elige **Internal** si todos los médicos pertenecen a la misma organización de Google Workspace. Para cuentas externas, agrega usuarios de prueba y prepara la publicación y la verificación que Google indique para los permisos solicitados. Los refresh tokens de una app externa en modo Testing con acceso a Calendar caducan después de siete días. [Guía OAuth para servidores web](https://developers.google.com/identity/protocols/oauth2/web-server)
2. Registra un cliente OAuth de tipo **Aplicación web**. En URI de redireccionamiento autorizado registra exactamente `${APP_URL}/api/integrations/google-calendar/callback`. Usa un origen HTTPS público sin barra final en producción. Configura `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_CALENDAR_TOKEN_KEY` en el servidor. Genera 32 bytes aleatorios en hexadecimal con `openssl rand -hex 32` y conserva la llave entre despliegues. Cambiarla invalida el cifrado de las conexiones existentes y requiere volver a autorizarlas.
3. Registra `openid` y `https://www.googleapis.com/auth/userinfo.email` para identificar la cuenta, `https://www.googleapis.com/auth/calendar.events` para leer y escribir eventos, `https://www.googleapis.com/auth/calendar.freebusy` para el alcance de disponibilidad y `https://www.googleapis.com/auth/calendar.calendarlist.readonly` para el selector. El importador usa `events.list` para distinguir eventos de Docallia incluso si se traslapan con eventos externos. Los calendarios de origen requieren al menos permiso de lectura de eventos y el destino requiere escritura. [Permisos de Calendar](https://developers.google.com/workspace/calendar/api/auth) · [Sincronización incremental](https://developers.google.com/workspace/calendar/api/guides/sync)
4. Aplica `20261224020000_google_calendar` con `pnpm db:migrate`. Configura los secretos de los [crons de producción](#5-crons-de-producción). El workflow llama a `GET /api/cron/calendar-sync` con `Authorization: Bearer <CRON_SECRET>` cada cinco minutos. Google Calendar usa consultas periódicas y prescinde de webhooks.
5. Desde **Perfil → Google Calendar**, conecta la cuenta y elige dónde enviar citas y qué calendarios deben bloquear horarios. Las citas existentes pendientes o confirmadas se encolan al elegir destino. El cron guarda únicamente IDs técnicos e intervalos ocupados de los eventos leídos. Los eventos enviados incluyen iniciales del paciente, hora y un enlace autenticado. Las citas presenciales enlazan a la agenda e incluyen el consultorio. Las citas por video enlazan a la sala de Docallia.

La disponibilidad usa la última copia de los próximos 60 días. La ventana se reconstruye diariamente y también cuando Google invalida el cursor de un calendario. Puede haber demora hasta que corra el cron. Si la autorización se revoca o vence, el perfil pide reautorizar y los bloqueos ya sincronizados se conservan hasta vencer o desconectar. Desconectar revoca el token y retira los bloqueos locales. Los eventos ya enviados permanecen en Google. Si se vuelve a conectar la misma cuenta, Docallia reutiliza los vínculos de eventos para reconciliar cambios pendientes al volver a elegir destino. La integración se oculta si faltan variables o en modo demo.

### Prueba manual de Google Calendar

1. En un entorno con las variables y una cuenta de prueba, conecta desde el perfil. Selecciona un destino escribible y uno o más calendarios de origen. Confirma que aparezcan el correo y la última sincronización después de ejecutar `Production crons`.
2. Crea, confirma y reagenda una cita de prueba. Ejecuta el cron tras cada cambio y confirma que Google muestra un solo evento con el nuevo horario y el enlace a esa cita. Cancela, ejecuta otro ciclo y verifica que el evento desaparezca. Para ejecutar ciclos seguidos, espera cuatro minutos entre llamadas o ajusta `nextSyncAt` en la base de pruebas.
3. Crea un evento ocupado externo dentro de 60 días. Después del siguiente ciclo verifica que el horario ya no se ofrezca por web, invitado, recepción ni voz. Comprueba que un evento libre o una cita exportada por Docallia no genera un bloqueo externo. Elimina el evento externo y comprueba que el horario se libera tras el siguiente ciclo.
4. Revoca el permiso desde la cuenta de Google y ejecuta otro ciclo. Comprueba el aviso de reautorización. Desconecta y confirma que se eliminan los bloqueos de Google. En otro despliegue sin las tres variables de Google Calendar, comprueba que desaparece la tarjeta.

## Lista de espera

El workflow de producción llama a `GET /api/cron/waitlist` cada cinco minutos, antes de despachar el outbox. Usa los mismos secretos `APP_URL` y `CRON_SECRET` de los demás crons. La vigencia de una oferta es de hasta 30 minutos y la siguiente se genera en la primera ejecución disponible del cron. Las demoras de GitHub pueden retrasar la primera oferta y el relevo.

Para SMS o WhatsApp, usa la cuenta Sent y el webhook de estado ya descritos. Configura `SENT_WAITLIST_OFFER_TEMPLATE` con el nombre exacto de una plantilla aprobada que reciba `date`, `time` y `url`. La URL abre `/lista-de-espera/oferta` en el dominio HTTPS de `APP_URL`. La aceptación requiere la cuenta de paciente destinataria. Activa primero el sandbox. Sin plantilla o con el envío deshabilitado, las ofertas se avisan en Docallia. El canal elegido en la lista es una preferencia. El envío requiere el consentimiento independiente `WAITLIST_OFFER` para esa clínica y canal, comprobado al encolar y antes de enviar.

## e.firma del SAT en documentos clínicos

En **Perfil → Datos para recetas y órdenes**, guarda el RFC de persona física.
El nombre de la cuenta y el RFC del perfil se comparan con el certificado.
El nombre admite diferencias de acentos, mayúsculas y espacios. El certificado
debe ser de e.firma personal, con uso de firma digital y no repudio.
La firma puede registrarse sobre la nota de consulta ya firmada internamente,
una receta vigente, o una orden o referencia emitida.

- Configura `APP_URL` con el origen HTTPS público y estable de producción. El QR
  enlaza a `/verificar/[signatureId]`, que debe poder abrirse sin iniciar sesión.
  Esta integración no necesita cuenta técnica del SAT, webhooks ni callbacks.
- `SAT_CA_BUNDLE_PATH` es una ruta opcional, de sólo lectura para el proceso, a
  un archivo PEM con las raíces e intermedias del SAT que emiten e.firma.
  Incluye en el despliegue las generaciones que deban verificarse. Obtén los
  certificados públicos por el canal oficial y verifica su procedencia y
  huellas antes de instalarlos. Puedes convertir cada DER con
  `openssl x509 -inform DER -in autoridad.cer -out autoridad.pem` y concatenar
  los PEM. Consulta el [manual de CENACE para instalar raíces del SAT](https://efirma.apps.cenace.gob.mx/files/Manual%20instalaciones%20certificados%20SAT.pdf).
- Sin el archivo, Docallia comprueba integridad, posesión de la llave y
  vigencia, y muestra **Cadena no verificada**. Con un archivo configurado,
  una cadena inválida o un paquete ilegible impiden registrar nuevas firmas.
  La consulta pública verifica de nuevo con las autoridades disponibles y
  las vigencias a la fecha de firma.
- La fecha de firma es la hora de recepción del servidor. La revisión de
  revocación por OCSP o CRL y el sellado de tiempo de un tercero quedan
  pendientes. «Cadena del SAT verificada» describe la cadena X.509.

El navegador descifra la llave en memoria con `node-forge` 1.4.5, cargado bajo
demanda al firmar. Se eligió por su soporte directo de PKCS#8 DER cifrado
con AES y 3DES, ejercitado con llaves sintéticas. El artefacto minificado
publicado mide unos 298 kB (79 kB con gzip). La versión está fijada y su
proyecto publica mantenimiento y correcciones. Web Crypto importa la llave
como no exportable y firma con RSA-SHA256. El servidor usa `node:crypto` para
verificar la firma y los enlaces criptográficos de la cadena, y Forge para
la lectura X.509 y las restricciones de la cadena. [Versiones de Forge](https://github.com/digitalbazaar/forge/releases).

La solicitud de guardado lleva el certificado, la firma y el digest. El
servidor reconstruye el JSON canónico v1 desde la base, con fechas UTC,
claves ordenadas y orden estable de diagnósticos y medicamentos. El paciente
y el médico quedan vinculados mediante sus identificadores. Los cambios de
perfil o las enmiendas independientes quedan fuera del contenido firmado.
La anulación preserva la receta original y su firma, y aparece en la consulta
pública. El QR verifica el registro clínico firmado en Docallia. La firma se
aplica al JSON clínico canónico.

### Prueba manual en un entorno de pruebas

1. Guarda el RFC y el nombre correspondientes al certificado de prueba.
   Completa los datos profesionales requeridos para generar los PDF.
2. Firma una nota de consulta y emite una receta y una orden. En cada
   documento abre **Firmar con e.firma**, carga `.cer`, `.key` y la contraseña.
   Prueba una contraseña errónea o un certificado de otro RFC antes de
   guardar la firma correcta.
3. Descarga la receta y la orden. Comprueba que el PDF muestre el firmante,
   RFC, serie, fecha y digest abreviado. Escanea el QR en una sesión sin
   autenticar. Comprueba que sólo muestre tipo, médico, fecha y estado.
4. Anula la receta y abre el mismo enlace. El estado debe incluir «Receta
   anulada» y el PDF debe conservar la firma registrada.
5. Repite la validación pública con y sin un bundle de pruebas. Usa
   certificados sintéticos para automatización y configura el bundle oficial
   en producción.

## Cédula SEP y privacidad de clínicas

### Consulta de cédula en la SEP

El portal [cedulaprofesional.sep.gob.mx](https://www.cedulaprofesional.sep.gob.mx) no publica una API documentada y protege la búsqueda con captcha. El endpoint histórico `buscaCedulaJson.action` dejó de ser estable. Por eso `src/server/integrations/sep/` define la interfaz `SepRegistry` y un parser probado con fixtures que acepta el formato actual (`cedula`, `nombre`, `primerApellido`, `segundoApellido`, `profesion`) y el histórico (`{ items: [{ idCedula, nombre, paterno, materno, titulo }] }`).

1. Contrata o despliega un servicio con acceso autorizado al registro que reciba `POST {"numCedula": "..."}` y devuelva ese JSON (404 si no existe). Configura `SEP_CEDULA_LOOKUP_URL` (HTTPS), `SEP_CEDULA_LOOKUP_TOKEN` (opcional, se envía como `Authorization: Bearer`) y `SEP_CEDULA_LOOKUP_ENABLED=true`.
2. Al registrarse un médico o cambiar cédula, nombre o especialidad, la cédula vuelve a `PENDING` y se consulta. Si nombre (sin acentos, títulos ni distinción de mayúsculas, con apellidos en cualquier orden) y profesión coinciden, queda `VERIFIED` con la nota «Verificada con SEP · Fuente: SEP · Registro Nacional de Profesionistas». Una coincidencia parcial, sin resultados, error o límite deja la cédula `PENDING` con el resultado adjunto para el administrador.
3. Sólo se guarda la cédula consultada, el resultado, la profesión registrada, la fuente y la fecha (`DoctorSepLookup`). Hay caché de una hora por instancia, un máximo global de 30 consultas por minuto (`LegalRateLimit`) y un tiempo límite de 3 s. Un fallo nunca bloquea el registro.
4. En `/admin/verificaciones` el botón **Reconsultar SEP** repite la consulta (como máximo una vez por minuto por médico).

### Aviso de privacidad, ARCO y contrato de encargo

Cada clínica es responsable del tratamiento de los datos de sus pacientes y Docallia es encargado.

- **Aviso de privacidad**: en **Privacidad** (dashboard), el OWNER o ADMIN edita la plantilla LFPDPPP generada con el nombre, domicilio y contacto de la clínica. Cada publicación crea una versión. El dueño ve un aviso de revisión legal obligatoria que no se muestra a pacientes. El aviso vigente se publica en `/privacidad/<slug>` y se enlaza en la reserva, el portal (`/patient/privacidad`), el detalle de cita y la variable `privacy_notice_url` de la confirmación por WhatsApp (requiere `APP_URL`; agrégala a la plantilla aprobada si se desea mostrar).
- **Solicitudes ARCO**: el paciente las presenta desde su portal; cualquier persona, desde el aviso público tras verificar un código enviado por correo (Resend: `ARCO_RESEND_API_KEY`, `ARCO_EMAIL_FROM`) o SMS (Sent: `ARCO_SMS_TEMPLATE` con `{{code}}`). Ambos requieren `ARCO_OTP_SECRET`. Sin ellos, el aviso indica usar el contacto de privacidad. Los plazos se calculan en días hábiles de la zona del consultorio (20 para responder, 15 para hacer efectiva la respuesta procedente) excluyendo fines de semana y descansos obligatorios de la LFT; agrega días inhábiles como Jueves y Viernes Santo o jornadas electorales en `ARCO_EXTRA_NONBUSINESS_DATES`. La bandeja marca vencidas y próximas a vencer (3 días hábiles) y el menú muestra el número de alertas. Cada cambio de estado queda en `ClinicalAuditEvent`. Para Acceso procedente se puede adjuntar la exportación PDF del expediente; la cancelación añade la explicación sobre conservación de cinco años (NOM-004-SSA3-2012) sin borrar el expediente.
- **Contrato de encargo**: versionado en `PROCESSOR_RELEASES` (`src/server/domain/clinic-legal/processor.ts`). Para publicar una versión nueva agrega una entrada al final; no edites una publicada. El OWNER lo acepta desde **Privacidad**; se guarda versión, texto, usuario, fecha e IP, y el PDF aceptado se descarga en `/api/clinic-legal/contract/<versión>`. Las clínicas creadas antes de una versión conservan acceso `PROCESSOR_AGREEMENT_GRACE_DAYS` días (30 por omisión); las nuevas deben aceptar antes de usar funciones clínicas protegidas con `requireProcessorAgreement` (hoy: exportación del expediente y adjunto ARCO).

### Prueba manual

1. Con `SEP_CEDULA_LOOKUP_ENABLED=true` y un doble HTTPS que devuelva `src/server/integrations/sep/fixtures/current.json`, registra un médico «María José Pérez López», especialidad medicina general, cédula `12345678`: debe quedar verificado. Cambia la especialidad a cardiología: vuelve a pendiente con resultado parcial. Usa **Reconsultar SEP**. Apaga el doble y repite: el registro se completa y queda «Servicio no disponible».
2. Como OWNER abre **Privacidad**, acepta el contrato, descarga el PDF, publica el aviso y ábrelo en `/privacidad/<slug>`. Comprueba el enlace en la reserva y en el detalle de una cita.
3. Como paciente con acceso al portal envía una solicitud de Cancelación desde **Privacidad**. Desde el aviso público envía otra de Acceso con verificación por correo. En el dashboard pásalas a revisión, responde y adjunta el expediente a la de Acceso; descarga el adjunto desde el portal y verifica el texto de conservación en la cancelación.
