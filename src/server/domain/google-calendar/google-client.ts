import { z } from "zod";
import type { CalendarConfig } from "./config";

const oauthScopes = [
  "openid",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.freebusy",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
];

const apiRoot = "https://www.googleapis.com/calendar/v3";
const tokenUrl = "https://oauth2.googleapis.com/token";
const identitySchema = z.object({
  sub: z.string(),
  email: z.string().email(),
  email_verified: z.literal(true),
});
const tokenSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  refresh_token_expires_in: z.number().positive().optional(),
  scope: z.string().optional(),
});

const calendarSchema = z.object({
  id: z.string(),
  summary: z.string().default("Calendario sin nombre"),
  summaryOverride: z.string().optional(),
  accessRole: z.string(),
  primary: z.boolean().optional(),
});

const dateSchema = z.object({
  date: z.string().optional(),
  dateTime: z.string().optional(),
  timeZone: z.string().optional(),
});
const eventPageSchema = z.object({
  timeZone: z.string().optional(),
  nextPageToken: z.string().optional(),
  nextSyncToken: z.string().optional(),
  items: z
    .array(
      z.object({
        id: z.string(),
        iCalUID: z.string().optional(),
        status: z.string().optional(),
        transparency: z.string().optional(),
        eventType: z.string().optional(),
        start: dateSchema.optional(),
        end: dateSchema.optional(),
        attendees: z
          .array(
            z.object({
              self: z.boolean().optional(),
              responseStatus: z.string().optional(),
            }),
          )
          .optional(),
        extendedProperties: z
          .object({
            private: z.record(z.string(), z.string()).optional(),
            shared: z.record(z.string(), z.string()).optional(),
          })
          .optional(),
      }),
    )
    .default([]),
});

export type CalendarEntry = {
  id: string;
  name: string;
  writable: boolean;
  primary: boolean;
};
export type GoogleEventPage = z.infer<typeof eventPageSchema>;

export class GoogleCalendarError extends Error {
  constructor(
    readonly status: number,
    readonly reauthorize = false,
  ) {
    super("No se pudo completar la operación en Google Calendar.");
  }
}

export class GoogleEventGone extends Error {}

export function authorizationUrl(
  config: CalendarConfig,
  attempt: { state: string; challenge: string },
) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: oauthScopes.join(" "),
    access_type: "offline",
    prompt: "consent select_account",
    code_challenge_method: "S256",
    code_challenge: attempt.challenge,
    state: attempt.state,
  }).toString();
  return url;
}

export function googleClient(
  config: CalendarConfig,
  http: typeof fetch = fetch,
  deadline?: AbortSignal,
) {
  const request = (url: string, init: RequestInit = {}) => {
    const timeout = AbortSignal.timeout(6000);
    return http(url, {
      ...init,
      cache: "no-store",
      signal: deadline ? AbortSignal.any([deadline, timeout]) : timeout,
    });
  };

  async function token(params: Record<string, string>) {
    const response = await request(tokenUrl, {
      method: "POST",
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        ...params,
      }),
    });
    if (!response.ok) {
      const error = z
        .object({ error: z.string() })
        .safeParse(await response.json().catch(() => null));
      throw new GoogleCalendarError(
        response.status,
        error.success && error.data.error === "invalid_grant",
      );
    }
    return tokenSchema.parse(await response.json());
  }

  function authenticated(
    accessToken: string,
    url: string,
    method = "GET",
    body?: object,
  ) {
    return request(url, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async function read<T, Input>(
    response: Response,
    schema: z.ZodType<T, z.ZodTypeDef, Input>,
  ) {
    if (!response.ok)
      throw new GoogleCalendarError(response.status, response.status === 401);
    return schema.parse(await response.json());
  }

  function eventPath(calendarId: string) {
    return `${apiRoot}/calendars/${encodeURIComponent(calendarId)}/events`;
  }

  return {
    async exchange(code: string, verifier: string) {
      const grant = await token({
        grant_type: "authorization_code",
        redirect_uri: config.redirectUri,
        code,
        code_verifier: verifier,
      });
      if (
        !grant.refresh_token ||
        !oauthScopes.every((scope) => grant.scope?.split(" ").includes(scope))
      ) {
        throw new GoogleCalendarError(403);
      }
      const identity = await read(
        await authenticated(
          grant.access_token,
          "https://openidconnect.googleapis.com/v1/userinfo",
        ),
        identitySchema,
      );
      return {
        identity,
        accessToken: grant.access_token,
        refreshToken: grant.refresh_token,
        expiresIn: grant.refresh_token_expires_in,
      };
    },
    refresh(refreshToken: string) {
      return token({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      });
    },
    async revoke(refreshToken: string) {
      const response = await request("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        body: new URLSearchParams({ token: refreshToken }),
      });
      if (response.ok) return;
      const error = z
        .object({ error: z.string() })
        .safeParse(await response.json().catch(() => null));
      if (
        response.status === 400 &&
        error.success &&
        error.data.error === "invalid_token"
      )
        return;
      throw new GoogleCalendarError(response.status);
    },
    async calendars(accessToken: string): Promise<CalendarEntry[]> {
      const calendars: CalendarEntry[] = [];
      let pageToken: string | undefined;
      do {
        const params = new URLSearchParams({
          minAccessRole: "reader",
          fields:
            "nextPageToken,items(id,summary,summaryOverride,accessRole,primary)",
        });
        if (pageToken) params.set("pageToken", pageToken);
        const page = await read(
          await authenticated(
            accessToken,
            `${apiRoot}/users/me/calendarList?${params}`,
          ),
          z.object({
            nextPageToken: z.string().optional(),
            items: z.array(calendarSchema).default([]),
          }),
        );
        pageToken = page.nextPageToken;
        calendars.push(
          ...page.items.map((calendar) => ({
            id: calendar.id,
            name: calendar.summaryOverride ?? calendar.summary,
            writable:
              calendar.accessRole === "owner" ||
              calendar.accessRole === "writer",
            primary: !!calendar.primary,
          })),
        );
      } while (pageToken);
      return calendars;
    },
    async listEvents(
      accessToken: string,
      calendarId: string,
      params: URLSearchParams,
    ): Promise<GoogleEventPage> {
      return read(
        await authenticated(accessToken, `${eventPath(calendarId)}?${params}`),
        eventPageSchema,
      );
    },
    async putEvent(
      accessToken: string,
      calendarId: string,
      id: string,
      body: object,
    ) {
      const base = eventPath(calendarId);
      const update = () =>
        authenticated(
          accessToken,
          `${base}/${encodeURIComponent(id)}?sendUpdates=none`,
          "PUT",
          body,
        );
      const updated = await update();
      if (updated.ok) return;
      if (updated.status === 410) throw new GoogleEventGone();
      if (updated.status !== 404)
        throw new GoogleCalendarError(updated.status, updated.status === 401);
      const inserted = await authenticated(
        accessToken,
        `${base}?sendUpdates=none`,
        "POST",
        { ...body, id },
      );
      if (inserted.ok) return;
      if (inserted.status === 409) {
        const existing = await update();
        if (existing.ok) return;
        if (existing.status === 404 || existing.status === 410)
          throw new GoogleEventGone();
        throw new GoogleCalendarError(existing.status, existing.status === 401);
      }
      throw new GoogleCalendarError(inserted.status, inserted.status === 401);
    },
    async deleteEvent(accessToken: string, calendarId: string, id: string) {
      const response = await authenticated(
        accessToken,
        `${eventPath(calendarId)}/${encodeURIComponent(id)}?sendUpdates=none`,
        "DELETE",
      );
      if (!response.ok && response.status !== 404 && response.status !== 410) {
        throw new GoogleCalendarError(response.status, response.status === 401);
      }
    },
  };
}

export type GoogleClient = ReturnType<typeof googleClient>;
