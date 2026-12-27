import { env } from "~/env";

type CalendarEnvironment = Pick<
  typeof env,
  | "GOOGLE_CLIENT_ID"
  | "GOOGLE_CLIENT_SECRET"
  | "GOOGLE_CALENDAR_TOKEN_KEY"
  | "APP_URL"
  | "DEMO_MODE"
>;

export function googleCalendarConfig(
  values: Partial<CalendarEnvironment> = env,
) {
  const {
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_CALENDAR_TOKEN_KEY,
    APP_URL,
  } = values;
  if (
    values.DEMO_MODE === "true" ||
    !GOOGLE_CLIENT_ID ||
    !GOOGLE_CLIENT_SECRET ||
    !APP_URL ||
    !GOOGLE_CALENDAR_TOKEN_KEY ||
    !/^[a-f\d]{64}$/i.test(GOOGLE_CALENDAR_TOKEN_KEY)
  )
    return null;
  let url: URL;
  try {
    url = new URL(APP_URL);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const { origin } = url;
  return {
    clientId: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    key: Buffer.from(GOOGLE_CALENDAR_TOKEN_KEY, "hex"),
    origin,
    redirectUri: new URL("/api/integrations/google-calendar/callback", origin)
      .href,
  };
}

export type CalendarConfig = NonNullable<
  ReturnType<typeof googleCalendarConfig>
>;
