# Docallia

Docallia ayuda a los consultorios médicos en México a administrar citas, expedientes, seguimientos y la comunicación con pacientes. Incluye un directorio de médicos, reserva pública, agenda de recepción y un portal de pacientes por invitación.

La aplicación usa Next.js 16 (App Router y Webpack), React 19, TypeScript, tRPC, Auth.js, Prisma 7 y PostgreSQL. La interfaz usa Tailwind CSS, shadcn y Radix. Vitest cubre la lógica de dominio.

## Desarrollo local

Usa Node.js 22 o 24, pnpm 9.9.0 y una base PostgreSQL de desarrollo.

1. Copia `.env.example` a `.env`. Configura las tres URL de PostgreSQL y genera un `AUTH_SECRET` de desarrollo. En una base local sin pooler puedes usar la misma conexión en las tres variables.
2. Instala las dependencias, aplica las migraciones y arranca la aplicación.

   ```sh
   pnpm install --frozen-lockfile
   pnpm db:migrate
   pnpm dev
   ```

3. Abre [localhost:3000](http://localhost:3000). Ejecuta `pnpm typecheck`, `pnpm test` y `pnpm lint` para verificar cambios. Si editas el esquema después de instalar, ejecuta `pnpm db:generate` para actualizar Prisma Client.

## Variables de entorno

Usa [`.env.example`](./.env.example) como inventario. Configura las credenciales por ambiente en Vercel y guarda los secretos locales en archivos ignorados por Git.

| Uso | Variables |
| --- | --- |
| PostgreSQL | `DATABASE_URL`, `POSTGRES_PRISMA_URL` para la conexión de la app y `POSTGRES_URL_NON_POOLING` para Prisma CLI y migraciones. |
| Sesión y URL | `AUTH_SECRET` (al menos 32 caracteres en producción), `APP_URL` con el dominio HTTPS canónico para integraciones y reservas públicas. |
| Rate limiting en producción | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`. |
| Archivos privados | `BLOB_STORE_ID`, `CLINICAL_STORE_ID` y las credenciales de cada store descritas en el ejemplo. |
| Crons | `CRON_SECRET` (al menos 32 caracteres). |
| Errores | `SENTRY_DSN` y `NEXT_PUBLIC_SENTRY_DSN`, opcionales e independientes. El DSN público se incorpora en la compilación. |
| Funciones opcionales | Variables `STRIPE_*`, `SENT_*`, `VAPI_*` y claves públicas de mapas según los servicios habilitados. [Integraciones](./docs/INTEGRACIONES.md) · [Vapi](./docs/VAPI_VOZ.md). |

## Migraciones

`pnpm db:migrate` ejecuta `prisma migrate deploy` y es la ruta oficial para bases nuevas y existentes. `pnpm vercel-build` ejecuta el mismo comando antes de construir la app. Las migraciones y sus backfills viven en [`prisma/migrations/`](./prisma/migrations). Usa `db:push` solo para prototipos en bases desechables.

### Reconciliar una base creada con db:push

1. Toma un respaldo y restaura una copia aislada. Apunta `POSTGRES_URL_NON_POOLING` a esa copia, confirma el destino y corre `pnpm exec prisma migrate status` para ver qué ya está registrado.
2. En otra base vacía aplica las migraciones de la versión que se usó para crear la base original. Compara el esquema de ambas y revisa, en orden, el SQL de cada migración sin historial. Verifica tablas, tipos, índices, restricciones, triggers y efectos sobre datos. Revisa la nulabilidad de `User.password` y `Notification.recipientUserId`, además de los backfills de notificaciones. Prisma puede ayudar a comparar esquemas, y los cambios de datos o triggers necesitan inspección aparte. [Guía de baselining de Prisma](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/baselining).
3. Si una migración está materializada por completo, regístrala con `pnpm exec prisma migrate resolve --applied NOMBRE_EXACTO_DE_LA_CARPETA`. Si está parcialmente aplicada, prepara y prueba SQL que complete sus efectos sin destruir datos y regístrala solo después de validarlos. Deja pendientes las migraciones cuyas operaciones aún tengan que ejecutarse completas.
4. Corre `pnpm db:migrate` sobre la copia reconciliada. Verifica el estado, recuentos y flujos principales. Repite en producción con respaldo reciente y durante una ventana coordinada. Conserva la lista de resoluciones y el SQL correctivo en el registro del despliegue.

La migración `20261223010000_doctor_license_verification` conserva visibles los perfiles existentes con estado `VERIFIED` y deja vacíos los datos de revisión histórica. Las altas posteriores quedan `PENDING`. Confirma que exista el trigger `doctor_license_change_requires_review` antes de resolver manualmente esa migración.

## Verificación de cédulas

1. Registra un médico de prueba. El resumen del dashboard muestra el aviso y el enlace al registro de la SEP. Confirma que el perfil esté ausente de `/doctores`, que el enlace directo al perfil y la reserva no lo ofrezcan y que la línea de voz no admita solicitudes.
2. Entra con una cuenta de confianza con rol global `ADMIN` y abre `/dashboard/admin/verificaciones`. La cuenta se provisiona por operación de base de datos y necesita iniciar sesión después de recibir el rol. La pantalla muestra las 50 solicitudes pendientes más antiguas y actualiza la lista tras cada revisión.
3. Contrasta nombre y número con la SEP. Aprueba o rechaza desde la pantalla, con nota opcional de hasta 500 caracteres. Comprueba que un médico aprobado aparezca y pueda recibir reservas cuando su agenda y configuración lo permitan. Un rechazo mantiene el perfil oculto.
4. Edita la cédula de un médico aprobado y confirma que el perfil vuelva a la lista de pendientes, quede oculto y requiera otra revisión.

## Crons

En producción, GitHub Actions ([`.github/workflows/cron.yml`](./.github/workflows/cron.yml)) llama a `/api/cron/messages` cada cinco minutos y a `/api/cron/notifications` cada quince, con `CRON_SECRET` como token Bearer. No se usan crons de Vercel porque el plan Hobby solo permite tareas diarias y una más frecuente en `vercel.json` hace fallar el despliegue. Requiere los secretos del repositorio `APP_URL` y `CRON_SECRET`.

Con una base de pruebas y Sent en sandbox o deshabilitado, exporta `CRON_SECRET` en el shell que ejecuta los comandos y prueba ambas rutas desde una terminal.

```sh
curl -i http://localhost:3000/api/cron/notifications
curl -i -H "Authorization: Bearer ${CRON_SECRET}" http://localhost:3000/api/cron/notifications
curl -i -H "Authorization: Bearer ${CRON_SECRET}" http://localhost:3000/api/cron/messages
```

La primera llamada devuelve `401`. Las llamadas autorizadas devuelven `200` si la tarea termina o el envío está deshabilitado. La integración de Sent y los logs de ejecución se describen en [INTEGRACIONES.md](./docs/INTEGRACIONES.md#5-crons-de-producción).

## Monitoreo de errores

Configura `SENTRY_DSN` para el servidor y `NEXT_PUBLIC_SENTRY_DSN` para el navegador según el alcance deseado. Cada entorno ejecuta sin reportar a Sentry si su DSN está vacío. Los eventos agrupan errores por origen y clase técnica. El filtrado del SDK solo permite esos datos y metadatos técnicos del evento. Los datos de la solicitud, entradas, identificadores, texto de excepciones y trazas se descartan. En el proyecto Sentry, habilita la opción de evitar el almacenamiento de direcciones IP. [Configuración de Sentry para Next.js](https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/apis/).

En un ambiente de pruebas, activa cada DSN y provoca un error sintético en el entorno correspondiente. En el navegador puedes ejecutar `setTimeout(() => { throw new Error("prueba"); }, 0)` desde DevTools y buscar `browser.error` en Sentry. Para el servidor, simula un fallo de la base de pruebas al ejecutar el cron de notificaciones autorizado y busca `cron.notifications`. Inspecciona los eventos recibidos y confirma que contienen únicamente los campos permitidos.

## Checklist manual de respaldos y PITR

- Activa respaldos automáticos y recuperación a un punto en el tiempo (PITR) en el proveedor de PostgreSQL. Registra responsable, retención y objetivos de recuperación de tu operación.
- Verifica el último respaldo y el punto de recuperación disponible antes de cada despliegue con migraciones. Incluye un plan separado para los dos stores privados de archivos.
- Restaura en una instancia aislada con integraciones de salida deshabilitadas. Comprueba sesión, agenda, integridad de expedientes, acceso a archivos y recuentos. Registra la fecha del punto restaurado y el tiempo real de recuperación.
- Si se requiere recuperar producción, detén escrituras y despachos, restaura en una instancia nueva, valida y cambia las conexiones de aplicación y migración de forma coordinada. Rehabilita los crons y verifica los pendientes antes de cerrar el incidente.

## Despliegue en Vercel

1. Configura el proyecto Pro o Enterprise con pnpm, las variables de Production y el comando de build `pnpm vercel-build`. Se despliega desde `main` y Prisma usa la conexión directa.
2. Aplica primero el procedimiento de reconciliación si corresponde. Valida las migraciones en una base aislada y verifica el respaldo de producción.
3. Tras el deploy, prueba el acceso, el directorio y una reserva con datos de prueba. Revisa los siguientes disparos de ambos crons y el reporte de errores si activaste el DSN.
4. Si reviertes la aplicación, verifica la compatibilidad de la versión anterior con los cambios de esquema desplegados. Para recuperar datos, sigue el procedimiento de respaldos y PITR.
