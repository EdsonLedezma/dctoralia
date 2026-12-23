# Línea E · Expediente y adopción

Migración `20261223050000_clinical_records_adoption`.

| Área                   | Modelos y puntos de entrada                                                                                                                                                                                                                                                                                                                                      |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Historia clínica       | `ClinicalHistory` guarda una historia por paciente y clínica, con número de versión, autor de la última edición y `ClinicalAuditEvent`. Se abre desde la ficha de un paciente en seguimiento. Usa `ClinicalObservation` para los signos vitales y el consentimiento existente para mostrar los antecedentes autorreportados.                                     |
| Diagnósticos           | `EncounterDiagnosis` guarda código, descripción y prioridad junto a la nota. Véase [el catálogo local](../src/lib/cie10/README.md). Los diagnósticos aparecen en la cronología y en el PDF del expediente.                                                                                                                                                       |
| Firma en pantalla      | `ConsentTemplate`, `InformedConsent` y `ConsentSignature`. Cada documento copia el texto renderizado, los datos del paciente y médico, el procedimiento, el lugar y la fecha de emisión. Los PNG de las firmas y el PDF se guardan como `ClinicalFile` de tipo `CONSENT` en Blob privado. La migración protege el consentimiento y sus firmas después de firmar. |
| Redacción              | `ClinicalNoteTemplate` y `ClinicalQuickPhrase` se administran en Consultorio. Se aplican dentro del borrador de la nota.                                                                                                                                                                                                                                         |
| Calendario             | `DoctorCalendarFeed` guarda el hash de un secreto aleatorio por médico. `/api/calendar/[token]` sirve iCalendar. La URL solo se muestra al generarla o regenerarla.                                                                                                                                                                                              |
| Cancelación y reagenda | `DoctorBookingSettings.cancellationNoticeHours` admite de 0 a 168 horas. El router de citas y el flujo de voz aplican la misma regla de servidor para pacientes.                                                                                                                                                                                                 |

## Prueba manual

Usa cuentas y datos de prueba en un entorno con PostgreSQL y el almacén clínico
privado configurado. Aplica la migración con `pnpm db:migrate` y genera el cliente
con `pnpm db:generate`.

1. Como médico, abre un paciente de tu agenda o seguimiento en **Pacientes**.
   Guarda su **Historia clínica del médico**. Recarga, edita y verifica que
   aumenta la versión. Registra una medición con **Ver o registrar signos
   vitales**. El antecedente informado por el paciente requiere permiso
   vigente para ese consultorio.
2. En **Consultorio**, guarda una plantilla SOAP y una frase rápida. En un
   borrador de consulta, aplica la plantilla a los campos vacíos e inserta la
   frase en un apartado. Conserva texto libre en la valoración y agrega
   diagnósticos buscando por texto o por `E119`. Marca uno como principal.
   Guarda, vuelve a abrir, firma y exporta el expediente. Comprueba que el PDF
   identifica los códigos y su prioridad.
3. En **Consultorio → Plantillas de consentimiento**, define el título y el
   cuerpo usando `{{paciente}}`, `{{doctor}}`, `{{procedimiento}}` y
   `{{fecha}}`. Incluye los riesgos, beneficios y la autorización para atender
   contingencias que correspondan al procedimiento. Desde la ficha del paciente,
   genera el documento, selecciona la consulta cuando corresponda, revisa los
   datos, captura ambas firmas y los testigos aplicables, y guarda. Descarga el
   PDF firmado y comprueba los nombres y las firmas. Una segunda solicitud de
   firma devuelve el PDF original.
4. Desde **Suscribirme en mi calendario**, copia el enlace generado. Agrégalo
   en Google Calendar desde una computadora o como suscripción en Calendario
   del iPhone. Comprueba iniciales, consultorio y hora de una cita. Regenera el
   enlace y comprueba que el anterior devuelve HTTP 404. El proveedor del
   calendario determina la frecuencia de actualización.
5. En **Consultorio → Reservas y comunicación**, guarda el teléfono del
   consultorio y una anticipación de 24 horas. Intenta cancelar y reagendar
   como paciente en el portal y por voz, primero fuera de la ventana y luego
   dentro. Dentro de la ventana el paciente debe recibir el teléfono.
   Confirma que el médico y recepción pueden gestionar esa misma cita.

Pasos de suscripción de los proveedores. [Google Calendar](https://support.google.com/calendar/answer/37100), [Calendario en el iPhone](https://support.apple.com/es-mx/guide/iphone/-iph3d1110d4/ios).

## Integración

- Línea B comparte `prisma/schema.prisma`, `appointment.ts` y
  `voice-appointments.ts`. Conserva las comprobaciones de anticipación dentro
  de las transacciones de cambio, además de la lógica de disponibilidad y
  ubicación de agenda. La configuración existente sigue con 0 horas por
  defecto. El portal, la política de cancelación y el calendario interpretan la
  hora en la zona que usa la disponibilidad compartida. Para citas heredadas
  sin clínica, usan la clínica del médico y después la zona de la ubicación.
- Si otra línea amplía el PDF clínico o modifica la carga de consultas, conserva
  el campo `diagnoses` en la proyección del expediente y el guardado
  transaccional antes de firmar la nota.
- El formato de consentimiento admite dos testigos opcionales por el alcance
  de la línea E. Para actos sujetos a la NOM-004, el numeral 10.1.1 requiere,
  entre otros elementos, dos firmas de testigos y contempla la firma de un
  representante en ciertos supuestos. La UI captura al paciente y al médico
  presencialmente. [NOM-004-SSA3-2012, Diario Oficial de la Federación](https://sidof.segob.gob.mx/notas/docFuente/5272787)

### Resolución de conflictos con las líneas A–D

| Archivo                                                | Resolución                                                                                                                                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/dashboard/page.tsx`                           | La vista recibe el estado de la cédula y la acción de suscripción. Recepción sigue entrando por la agenda.                                                                                                                                        |
| `src/components/operations/doctor-overview.tsx`        | La jornada conserva el aviso de verificación de cédula y ofrece la suscripción al calendario.                                                                                                                                                     |
| `src/app/dashboard/patients/[patientId]/page.tsx`      | La ficha conserva recetas, órdenes, descargas y notas de importación junto con historia clínica, diagnósticos, consentimientos y herramientas SOAP.                                                                                               |
| `src/app/patient/appointments/page.tsx`                | La disponibilidad conserva la zona de la clínica y el portal usa el límite y el teléfono devueltos por el servidor.                                                                                                                               |
| `src/server/api/routers/appointment.ts`                | Crear y reagendar usan `getDoctorAvailability`. Crear conserva el filtro de cédula verificada para el paciente. Reagendar y cancelar aplican la anticipación dentro de la transacción y verifican el estado y la última actualización de la cita. |
| `src/server/domain/messaging/appointment-reminders.ts` | Los recordatorios reutilizan las funciones de zona horaria de disponibilidad y exportan `appointmentInstant` para calendario y política.                                                                                                          |
| `src/types/clinical-pdf.d.ts`                          | La firma compartida de `PDFDocument.image` admite el ajuste de tamaño que usan las recetas, órdenes y consentimientos.                                                                                                                            |

Voz verifica la cédula y la anticipación dentro de la transacción. Una prueba
cubre el rechazo por anticipación para cancelar y reagendar, y la prueba de
excepciones de agenda conserva el rechazo de una reagenda que intenta ocupar un
horario bloqueado con la política de anticipación desactivada.
