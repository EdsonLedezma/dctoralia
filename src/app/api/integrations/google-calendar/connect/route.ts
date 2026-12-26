import { NextResponse } from "next/server";
import { createTRPCContext } from "~/server/api/trpc";
import { googleCalendarConfig } from "~/server/domain/google-calendar/config";
import { ownedCalendarDoctor } from "~/server/domain/google-calendar/connection";
import { newOAuthAttempt } from "~/server/domain/google-calendar/credentials";
import { authorizationUrl } from "~/server/domain/google-calendar/google-client";

export async function POST(request: Request) {
  const config = googleCalendarConfig();
  if (!config) return new Response(null, { status: 404 });
  if (request.headers.get("origin") !== config.origin)
    return new Response(null, { status: 403 });

  const ctx = await createTRPCContext({ headers: request.headers });
  const doctor = await ownedCalendarDoctor(
    ctx.db,
    ctx.session?.user,
    await ctx.getWorkspace(),
  );
  if (!doctor?.clinicId) return new Response(null, { status: 403 });

  const attempt = newOAuthAttempt(config.key, doctor.id, doctor.clinicId);
  const response = NextResponse.redirect(
    authorizationUrl(config, attempt),
    303,
  );
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set("dopilot-google-calendar-oauth", attempt.cookie, {
    path: "/api/integrations/google-calendar/callback",
    maxAge: 600,
    httpOnly: true,
    secure: config.origin.startsWith("https:"),
    sameSite: "lax",
  });
  return response;
}
