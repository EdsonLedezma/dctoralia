# Línea H · Lista de espera y reportes

## Cambios

- `WaitlistEntry` guarda clínica, médico, paciente, servicio opcional, fechas locales, franjas, canal y estado. Las solicitudes activas se ordenan por alta y se desempatan por ID. Desde el portal se ofrece el alta cuando la reserva del servicio no tiene horarios. Desde recepción, la acción está en **Agenda → Nueva cita**, después de seleccionar la ficha del paciente.
- `WaitlistRelease` registra el intervalo liberado junto al cambio de cita o la eliminación del bloqueo. `WaitlistOffer` registra los intentos y su resultado. El cron comprueba agenda, duración, consultorio y preferencias con `getDoctorAvailability`. Una oferta caduca en 30 minutos o al inicio del horario, lo que ocurra primero. Al vencer, la solicitud puede volver a participar en otras liberaciones y la misma liberación avanza a otra persona. La aceptación reserva como `PENDING` con la validación habitual en una transacción `Serializable`.
- La bandeja de Docallia abre `/patient/lista-de-espera`. Los mensajes usan el outbox y el consentimiento `WAITLIST_OFFER`. En una oferta enviada por mensaje, el token viaja en el fragmento del enlace y se verifica mediante POST con la sesión del paciente. La base de ofertas almacena su hash. El outbox conserva el enlace destinado al envío.
- `/dashboard/reportes` y su CSV comparten el resultado de las mismas consultas. OWNER y ADMIN trabajan dentro de su clínica. DOCTOR ve su propia actividad. Recepción queda fuera de los reportes. Los datos se agregan sin exportar identificadores ni nombres de pacientes.
- La migración `20261224030000_waitlist_and_reports` añade tres tablas, los estados y canales, los valores de los enums de avisos y consentimiento, e índices para la cola, las ofertas y el historial de pacientes.

## Definiciones del reporte

| Métrica | Criterio |
| --- | --- |
| Citas por estado | Fecha programada dentro de las fechas locales, ambas inclusive. |
| Tasa de faltas | Faltas entre citas sin cancelar cuyo final programado ya pasó. |
| Cancelaciones tardías | La última cancelación ocurrió después del límite de anticipación de la cita. Se usa la política registrada con el evento y, para eventos anteriores, la configuración actual. Una política de cero horas desactiva el conteo. |
| Nuevos y recurrentes | Pacientes distintos con cita completada en el periodo. Recurrente significa que ya tuvo una cita completada antes del inicio del periodo con alguno de los médicos incluidos en el reporte de esa clínica. El historial se comparte entre consultorios de la misma clínica. |
| Ingresos | Total MXN por método de pagos vigentes, según el momento del cobro en zona horaria de la clínica. |
| Ocupación | Minutos reservados, incluidas las faltas, entre minutos de bloques activos tras descontar bloqueos. Se usa la agenda configurada al consultar. Una reserva fuera de bloques cuenta en el numerador y puede llevar la ocupación arriba de 100 %. |
| Espera para cita | Promedio entre creación de la cita y su inicio programado, en citas sin cancelar. |
| Conversión | Ofertas registradas en el periodo que terminaron reservadas, sobre ofertas del periodo. Sin filtro de consultorio se muestra también el porcentaje de solicitudes ingresadas en el periodo que terminaron en cita. |

## Producción

1. Aplica las migraciones versionadas. En GitHub Actions configura `APP_URL` y `CRON_SECRET`. En Vercel usa el mismo `CRON_SECRET` y configura `APP_URL` con el origen HTTPS canónico. El workflow de GitHub programa la lista de espera cada cinco minutos. El cron también puede ejecutarse manualmente desde Actions.
2. Para mensajes, configura la cuenta Sent y su webhook de estado ya existente, y una plantilla aprobada cuyo nombre se guarda en la variable opcional `SENT_WAITLIST_OFFER_TEMPLATE`. La plantilla acepta `date`, `time` y `url`. Valida primero con sandbox. El enlace abre `/lista-de-espera/oferta` y pide iniciar sesión con la cuenta destinataria. [Configuración de integraciones](./INTEGRACIONES.md#lista-de-espera)
3. El paciente puede activar o revocar **Ofertas de lista de espera** en **Mi perfil → Mensajes de recordatorio** para la clínica y el canal. La elección de canal al inscribirse no registra consentimiento. Si recepción inscribe una ficha invitada, el paciente necesita una cuenta vinculada para consultar y aceptar la oferta.

## Prueba manual

1. En una clínica con un médico verificado, bloquea su disponibilidad para un servicio. Inicia sesión como paciente y abre la reserva del servicio. En el paso de fecha y hora, entra a la lista de espera. Desde recepción, selecciona a otro paciente del mismo consultorio en **Nueva cita** y agrégalo para las mismas fechas y franjas.
2. Elimina el bloqueo, cancela una cita futura o reagéndala. Llama a `GET /api/cron/waitlist` con `Authorization: Bearer <CRON_SECRET>`. Revisa que llegue una sola oferta en Docallia a la primera persona compatible. Para comprobar el relevo, deja vencer la oferta y ejecuta de nuevo el cron. Para comprobar el conflicto, toma el horario desde una reserva ordinaria antes de que se acepte la oferta.
3. Acepta una oferta con la cuenta destinataria. Comprueba que sólo exista una solicitud de cita al repetir la aceptación. Con Sent en sandbox, prueba una vez sin consentimiento y otra con consentimiento para el propósito y canal correctos. Verifica la revocación y el enlace con la cuenta del paciente.
4. Introduce citas, faltas, un bloqueo y pagos vigentes y anulados. Abre **Reportes**, cambia el periodo, médico y consultorio, y compara el CSV con la vista. Repite con cuentas OWNER/ADMIN, DOCTOR y RECEPTIONIST.

## Verificación

- `pnpm db:generate`, `pnpm typecheck` y `pnpm lint` completados. Lint arrojó el aviso previo de `clientPayload` en `src/app/api/avatar-upload/route.ts`.
- `pnpm test` con `DOPILOT_WAITLIST_TEST_DATABASE_URL` sobre PostgreSQL 16 ejecutó 239 pruebas en 60 archivos. Incluyó emparejamiento, concurrencia, caducidad, relevo, consentimiento, métricas y bordes de zona horaria. Usa una base desechable y migrada para esta variable. CI la activa con su servicio PostgreSQL.
- `SKIP_ENV_VALIDATION=true pnpm build` compiló con Next.js 16.4.6 y generó las rutas nuevas.
- `prisma migrate deploy` aplicó las 20 migraciones en PostgreSQL 16 limpio. `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` devolvió `No difference detected.`.
- Queda la validación en navegador con cuentas de la clínica y un envío con la plantilla real de Sent en sandbox.

## Integración de ramas

Los cambios aditivos merecen revisión al integrar `prisma/schema.prisma`, `src/env.js`, `.env.example`, `src/server/api/root.ts`, `docs/INTEGRACIONES.md` y los workflows. Revisa también los puntos que registran liberaciones en las mutaciones de cita y de bloqueos al integrar Stripe Connect y Google Calendar. La aceptación usa la lógica de disponibilidad de la rama base y la reserva como solicitud, por lo que los cambios concurrentes que agreguen requisitos de anticipo o nuevos bloqueos deben validarse también en ese recorrido.
