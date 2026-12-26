# Roadmap: integraciones y fase 3

Estado: líneas F–K implementadas e integradas en `feat/roadmap-fase-3`
(2026-12-23), que parte de `feat/roadmap-produccion`. Falta probarlas con
credenciales reales.

Alcance: lo que quedó fuera de `docs/ROADMAP_PRODUCCION.md` por requerir
credenciales externas, más la fase 3. Todo se programa para funcionar sin
credenciales (las integraciones quedan apagadas) y se activa en producción con
variables de entorno. La facturación CFDI y los respaldos quedan fuera.

## Líneas de trabajo

| Línea | Alcance | Prefijo de migración |
| --- | --- | --- |
| F. Stripe Connect | Cuenta conectada (Express) por clínica, onboarding, anticipo en línea al reservar, reembolso según la política de cancelación, conciliación con `AppointmentPayment` | `20261224010000_*` |
| G. Google Calendar | OAuth por doctor, tokens cifrados, envío de citas al calendario, ocupado del calendario bloquea la disponibilidad, sincronización incremental | `20261224020000_*` |
| H. Lista de espera y reportes | Lista de espera con oferta automática al liberarse un horario; reportes de faltas, pacientes nuevos y recurrentes, ingresos y ocupación | `20261224030000_*` |
| I. Telemedicina | Modalidad por servicio (presencial o video), sala de video por cita, acceso del paciente desde el portal, consentimiento de teleconsulta | `20261224040000_*` |
| J. e.firma | Firma de recetas y notas con la e.firma del SAT en el navegador (la llave privada nunca sale del equipo), verificación en servidor, página pública de verificación | `20261224050000_*` |
| K. Cédula SEP y textos legales | Consulta automática de cédula con revisión manual de respaldo; aviso de privacidad por clínica, solicitudes ARCO con plazos, contrato de encargado aceptado y versionado | `20261224060000_*` |

## Variables de entorno nuevas (todas opcionales)

Cada línea documenta las suyas en `.env.example`, `src/env.js` y
`docs/INTEGRACIONES.md`. Sin ellas, la función se oculta o queda en modo manual
y el build pasa igual.

## Criterios de salida

- `pnpm typecheck`, `pnpm test`, `pnpm lint` y `pnpm build` pasan.
- El CI aplica todas las migraciones y `migrate diff` no muestra diferencias.
- Con las integraciones apagadas, la app se comporta igual que antes.

## Pendientes conocidos

- La lista de espera solo ofrece horarios presenciales; los servicios por
  video quedan fuera de las ofertas automáticas.
- La consulta automática a la SEP necesita un servicio autorizado: el portal
  no tiene API pública y usa captcha. Sin él, la verificación sigue manual.
- e.firma: sin revocación (OCSP/CRL) ni sellado de tiempo; la cadena se valida
  solo si se configura `SAT_CA_BUNDLE_PATH`.
- No hay limpieza programada de `LegalRateLimit` ni `ClinicArcoChallenge`.
- El contrato de encargado solo protege la exportación del expediente.
- Los textos legales requieren revisión antes del lanzamiento.
