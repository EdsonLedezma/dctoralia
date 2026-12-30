import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  /**
   * Specify your server-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars.
   */
  server: {
    AUTH_SECRET:
      process.env.NODE_ENV === "production"
        ? z.string().min(32)
        : z.string().optional(),

    DATABASE_URL: z.string().url(),
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    // Removed Google OAuth envs
    POSTGRES_URL_NON_POOLING: z.string(),
    POSTGRES_PRISMA_URL: z.string(),
    PROFILE_BLOB_READ_WRITE_TOKEN: z.string().min(1).optional(),
    BLOB_STORE_ID: z.string().optional(),
    BLOB_WEBHOOK_PUBLIC_KEY: z.string().optional(),
    CLINICAL_READ_WRITE_TOKEN: z.string().min(1).optional(),
    CLINICAL_STORE_ID: z.string().optional(),
    CLINICAL_WEBHOOK_PUBLIC_KEY: z.string().optional(),
    VERCEL_OIDC_TOKEN: z.string().optional(),
    APP_URL: z.string().url().optional(),
    SAT_CA_BUNDLE_PATH: z.string().optional(),
    STRIPE_SECRET_KEY: z.string().min(1).optional(),
    STRIPE_CONNECT_WEBHOOK_SECRET: z.string().min(1).optional(),
    STRIPE_CONNECT_APPLICATION_FEE_CENTS: z.coerce
      .number()
      .int()
      .min(0)
      .max(99999999)
      .optional(),
    STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
    STRIPE_PRICE_PRO: z.string().startsWith("price_").optional(),
    STRIPE_PRICE_AGENTIC: z.string().startsWith("price_").optional(),
    STRIPE_PRICE_ENTERPRISE: z.string().startsWith("price_").optional(),
    STRIPE_PRICE_ENTERPRISE_DOCTOR: z.string().startsWith("price_").optional(),
    STRIPE_PRICE_CUSTOM: z.string().startsWith("price_").optional(),
    VALIDATION_FEEDBACK_ENABLED: z.enum(["true", "false"]).default("true"),
    // Optional closing instant; without it feedback stays open while enabled.
    VALIDATION_FEEDBACK_UNTIL: z.string().datetime().optional(),
    SENT_APPOINTMENT_CONFIRMATION_TEMPLATE: z.string().min(1).optional(),
    SENT_BOOKING_RECEIVED_TEMPLATE: z.string().min(1).optional(),
    SENT_PORTAL_INVITATION_TEMPLATE: z.string().min(1).optional(),
    SENT_PASSWORD_RESET_TEMPLATE: z.string().min(1).optional(),
    DEMO_MODE: z.enum(["true", "false"]).default("false"),
    SENT_API_KEY: z.string().min(1).optional(),
    SENT_PROFILE_ID: z.string().uuid().optional(),
    SENT_WEBHOOK_SECRET: z.string().min(1).optional(),
    SENT_TEST_TEMPLATE: z.string().min(1).optional(),
    SENT_APPOINTMENT_REMINDER_TEMPLATE: z.string().min(1).optional(),
    SENT_FOLLOW_UP_REMINDER_TEMPLATE: z.string().min(1).optional(),
    SENT_WAITLIST_OFFER_TEMPLATE: z.string().min(1).optional(),
    SENT_ENABLED: z.enum(["true", "false"]).default("false"),
    SENT_SANDBOX: z.enum(["true", "false"]).default("true"),
    VAPI_API_KEY: z.string().min(1).optional(),
    VAPI_WEBHOOK_TOKEN: z.string().min(32).optional(),
    VAPI_WEBHOOK_CREDENTIAL_ID: z.string().uuid().optional(),
    DAILY_API_KEY: z.string().min(1).optional(),
    SENT_VIDEO_CONFIRMATION_TEMPLATE: z.string().min(1).optional(),
    SENT_VIDEO_REMINDER_TEMPLATE: z.string().min(1).optional(),
    CRON_SECRET: z.string().min(32).optional(),
    SENTRY_DSN: z.string().url().optional(),
    UPSTASH_REDIS_REST_URL: z.string().url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    GOOGLE_CALENDAR_TOKEN_KEY: z
      .string()
      .regex(/^[a-f\d]{64}$/i)
      .optional(),
    SEP_CEDULA_LOOKUP_ENABLED: z.enum(["true", "false"]).optional(),
    SEP_CEDULA_LOOKUP_URL: z.string().url().optional(),
    SEP_CEDULA_LOOKUP_TOKEN: z.string().min(1).optional(),
    ARCO_OTP_SECRET: z.string().min(32).optional(),
    ARCO_RESEND_API_KEY: z.string().min(1).optional(),
    ARCO_EMAIL_FROM: z.string().email().optional(),
    ARCO_SMS_TEMPLATE: z.string().min(1).optional(),
    PROCESSOR_AGREEMENT_GRACE_DAYS: z
      .string()
      .regex(/^\d{1,3}$/)
      .optional(),
    ARCO_EXTRA_NONBUSINESS_DATES: z.string().optional(),
  },

  /**
   * Specify your client-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars. To expose them to the client, prefix them with
   * `NEXT_PUBLIC_`.
   */
  client: {
    NEXT_PUBLIC_SENTRY_DSN: z.string().url().optional(),
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: z.string().min(1).optional(),
    NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID: z.string().min(1).optional(),
  },

  /**
   * You can't destruct `process.env` as a regular object in the Next.js edge runtimes (e.g.
   * middlewares) or client-side so we need to destruct manually.
   */
  runtimeEnv: {
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY:
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
    NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID: process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID,
    AUTH_SECRET: process.env.AUTH_SECRET,
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: process.env.NODE_ENV,
    // Removed Google OAuth envs
    POSTGRES_URL_NON_POOLING: process.env.POSTGRES_URL_NON_POOLING,
    POSTGRES_PRISMA_URL: process.env.POSTGRES_PRISMA_URL,
    PROFILE_BLOB_READ_WRITE_TOKEN: process.env.PROFILE_BLOB_READ_WRITE_TOKEN,
    BLOB_STORE_ID: process.env.BLOB_STORE_ID,
    BLOB_WEBHOOK_PUBLIC_KEY: process.env.BLOB_WEBHOOK_PUBLIC_KEY,
    CLINICAL_READ_WRITE_TOKEN: process.env.CLINICAL_READ_WRITE_TOKEN,
    CLINICAL_STORE_ID: process.env.CLINICAL_STORE_ID,
    CLINICAL_WEBHOOK_PUBLIC_KEY: process.env.CLINICAL_WEBHOOK_PUBLIC_KEY,
    VERCEL_OIDC_TOKEN: process.env.VERCEL_OIDC_TOKEN,
    APP_URL: process.env.APP_URL,
    SAT_CA_BUNDLE_PATH: process.env.SAT_CA_BUNDLE_PATH,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_CONNECT_WEBHOOK_SECRET: process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
    STRIPE_CONNECT_APPLICATION_FEE_CENTS:
      process.env.STRIPE_CONNECT_APPLICATION_FEE_CENTS,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_PRICE_PRO: process.env.STRIPE_PRICE_PRO,
    STRIPE_PRICE_AGENTIC: process.env.STRIPE_PRICE_AGENTIC,
    STRIPE_PRICE_ENTERPRISE: process.env.STRIPE_PRICE_ENTERPRISE,
    STRIPE_PRICE_ENTERPRISE_DOCTOR: process.env.STRIPE_PRICE_ENTERPRISE_DOCTOR,
    STRIPE_PRICE_CUSTOM: process.env.STRIPE_PRICE_CUSTOM,
    VALIDATION_FEEDBACK_ENABLED: process.env.VALIDATION_FEEDBACK_ENABLED,
    VALIDATION_FEEDBACK_UNTIL: process.env.VALIDATION_FEEDBACK_UNTIL,
    SENT_APPOINTMENT_CONFIRMATION_TEMPLATE:
      process.env.SENT_APPOINTMENT_CONFIRMATION_TEMPLATE,
    SENT_BOOKING_RECEIVED_TEMPLATE: process.env.SENT_BOOKING_RECEIVED_TEMPLATE,
    SENT_PORTAL_INVITATION_TEMPLATE:
      process.env.SENT_PORTAL_INVITATION_TEMPLATE,
    SENT_PASSWORD_RESET_TEMPLATE: process.env.SENT_PASSWORD_RESET_TEMPLATE,
    DEMO_MODE: process.env.DEMO_MODE,
    SENT_API_KEY: process.env.SENT_API_KEY,
    SENT_PROFILE_ID: process.env.SENT_PROFILE_ID,
    SENT_WEBHOOK_SECRET: process.env.SENT_WEBHOOK_SECRET,
    SENT_TEST_TEMPLATE: process.env.SENT_TEST_TEMPLATE,
    SENT_APPOINTMENT_REMINDER_TEMPLATE:
      process.env.SENT_APPOINTMENT_REMINDER_TEMPLATE,
    SENT_FOLLOW_UP_REMINDER_TEMPLATE:
      process.env.SENT_FOLLOW_UP_REMINDER_TEMPLATE,
    SENT_WAITLIST_OFFER_TEMPLATE: process.env.SENT_WAITLIST_OFFER_TEMPLATE,
    SENT_ENABLED: process.env.SENT_ENABLED,
    SENT_SANDBOX: process.env.SENT_SANDBOX,
    VAPI_API_KEY: process.env.VAPI_API_KEY,
    VAPI_WEBHOOK_TOKEN: process.env.VAPI_WEBHOOK_TOKEN,
    VAPI_WEBHOOK_CREDENTIAL_ID: process.env.VAPI_WEBHOOK_CREDENTIAL_ID,
    DAILY_API_KEY: process.env.DAILY_API_KEY,
    SENT_VIDEO_CONFIRMATION_TEMPLATE:
      process.env.SENT_VIDEO_CONFIRMATION_TEMPLATE,
    SENT_VIDEO_REMINDER_TEMPLATE: process.env.SENT_VIDEO_REMINDER_TEMPLATE,
    CRON_SECRET: process.env.CRON_SECRET,
    SENTRY_DSN: process.env.SENTRY_DSN,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_CALENDAR_TOKEN_KEY: process.env.GOOGLE_CALENDAR_TOKEN_KEY,
    SEP_CEDULA_LOOKUP_ENABLED: process.env.SEP_CEDULA_LOOKUP_ENABLED,
    SEP_CEDULA_LOOKUP_URL: process.env.SEP_CEDULA_LOOKUP_URL,
    SEP_CEDULA_LOOKUP_TOKEN: process.env.SEP_CEDULA_LOOKUP_TOKEN,
    ARCO_OTP_SECRET: process.env.ARCO_OTP_SECRET,
    ARCO_RESEND_API_KEY: process.env.ARCO_RESEND_API_KEY,
    ARCO_EMAIL_FROM: process.env.ARCO_EMAIL_FROM,
    ARCO_SMS_TEMPLATE: process.env.ARCO_SMS_TEMPLATE,
    PROCESSOR_AGREEMENT_GRACE_DAYS: process.env.PROCESSOR_AGREEMENT_GRACE_DAYS,
    ARCO_EXTRA_NONBUSINESS_DATES: process.env.ARCO_EXTRA_NONBUSINESS_DATES,
  },
  /**
   * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially
   * useful for Docker builds.
   */
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  /**
   * Makes it so that empty strings are treated as undefined. `SOME_VAR: z.string()` and
   * `SOME_VAR=''` will throw an error.
   */
  emptyStringAsUndefined: true,
});
