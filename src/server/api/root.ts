import { patientPortalRouter } from "~/server/api/routers/patient-portal";
import { patientDoctorsRouter } from "~/server/api/routers/patient-doctors";
import { agendaAdministratorRouter } from "~/server/api/routers/agenda-administrator";
import { patientPortalUploadsRouter } from "~/server/api/routers/patient-portal-uploads";
import { guestBookingRouter } from "~/server/api/routers/guest-booking";
import { validationFeedbackRouter } from "~/server/api/routers/validation-feedback";
import { authRouter } from "~/server/api/routers/auth";
import { doctorVerificationRouter } from "~/server/api/routers/doctor-verification";
import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";
import { useAppointment } from "~/server/api/routers/appointment";
import { usePatients } from "~/server/api/routers/patients";
import { useUsers } from "~/server/api/routers/users";
import { useDoctor } from "~/server/api/routers/doctor";
import { useSchedule } from "~/server/api/routers/schedule";
import { useService } from "~/server/api/routers/service";
import { useNotifications } from "~/server/api/routers/notifications";
import { reviewRouter } from "~/server/api/routers/review";
import { workspaceRouter } from "~/server/api/routers/workspace";
import { billingRouter } from "~/server/api/routers/billing";
import { messagingRouter } from "~/server/api/routers/messaging";
import { clinicalAdoptionRouter } from "~/server/api/routers/clinical-adoption";
import { clinicalRouter } from "~/server/api/routers/clinical";
import { voiceAgentRouter } from "~/server/api/routers/voice-agent";
import { paymentsRouter } from "~/server/api/routers/payments";
import { patientsImportRouter } from "~/server/api/routers/patients-import";
import { telemedicineRouter } from "~/server/api/routers/telemedicine";
import { legalRouter } from "~/server/api/routers/legal";
import { googleCalendarRouter } from "~/server/api/routers/google-calendar";

import { stripeConnectRouter } from "~/server/api/routers/stripe-connect";
import { reportsRouter } from "~/server/api/routers/reports";
import { waitlistRouter } from "~/server/api/routers/waitlist";
import { documentSignaturesRouter } from "~/server/api/routers/document-signatures";
import { clinicLegalRouter } from "~/server/api/routers/clinic-legal";

/**
 * This is the primary router for your server.
 *
 * All routers added in /api/routers should be manually added here.
 */
export const appRouter = createTRPCRouter({
  patientPortal: patientPortalRouter,
  patientDoctors: patientDoctorsRouter,
  agendaAdministrator: agendaAdministratorRouter,
  patientPortalUploads: patientPortalUploadsRouter,
  guestBooking: guestBookingRouter,
  validationFeedback: validationFeedbackRouter,
  auth: authRouter,
  appointments: useAppointment,
  patients: usePatients,
  patientsImport: patientsImportRouter,
  payments: paymentsRouter,
  users: useUsers,
  doctor: useDoctor,
  doctorVerification: doctorVerificationRouter,
  schedule: useSchedule,
  services: useService,
  notifications: useNotifications,
  review: reviewRouter,
  workspace: workspaceRouter,
  billing: billingRouter,
  messaging: messagingRouter,
  clinical: clinicalRouter,
  clinicalAdoption: clinicalAdoptionRouter,
  voiceAgent: voiceAgentRouter,
  legal: legalRouter,
  telemedicine: telemedicineRouter,
  stripeConnect: stripeConnectRouter,
  googleCalendar: googleCalendarRouter,
  reports: reportsRouter,
  waitlist: waitlistRouter,
  documentSignatures: documentSignaturesRouter,
  clinicLegal: clinicLegalRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;

/**
 * Create a server-side caller for the tRPC API.
 * @example
 * const trpc = createCaller(createContext);
 * const res = await trpc.post.all();
 *       ^? Post[]
 */
export const createCaller = createCallerFactory(appRouter);
