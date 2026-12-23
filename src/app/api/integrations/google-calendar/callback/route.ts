import { type NextRequest, NextResponse } from "next/server";
import { createTRPCContext } from "~/server/api/trpc";
import { googleCalendarConfig } from "~/server/domain/google-calendar/config";
import {
  GoogleAccountMismatch,
  ownedCalendarDoctor,
  saveGrant,
} from "~/server/domain/google-calendar/connection";
import { verifyOAuthAttempt } from "~/server/domain/google-calendar/credentials";
import { googleClient } from "~/server/domain/google-calendar/google-client";

export async function GET(request: NextRequest) {
  const config = googleCalendarConfig();
  if (!config) return new Response(null, { status: 404 });
  const cookie = "dopilot-google-calendar-oauth";
  function finish(outcome: string, origin: string) {
    const location = new URL("/dashboard/profile", origin);
    location.searchParams.set("googleCalendar", outcome);
    const response = NextResponse.redirect(location, 303);
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    response.cookies.set(cookie, "", {
      path: "/api/integrations/google-calendar/callback",
      maxAge: 0,
      httpOnly: true,
      secure: origin.startsWith("https:"),
      sameSite: "lax",
    });
    return response;
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const verifier = request.cookies.get(cookie)?.value;
  const attempt =
    state && verifier ? verifyOAuthAttempt(config.key, state, verifier) : null;
  if (!code || !attempt) return finish("error", config.origin);
  const ctx = await createTRPCContext({ headers: request.headers });
  const doctor = await ownedCalendarDoctor(
    ctx.db,
    ctx.session?.user,
    await ctx.getWorkspace(),
  );
  if (doctor?.id !== attempt.doctorId || doctor.clinicId !== attempt.clinicId) {
    return finish("error", config.origin);
  }

  try {
    const grant = await googleClient(config).exchange(code, attempt.verifier);
    await saveGrant(ctx.db, config, doctor.id, doctor.clinicId, grant);
    return finish("connected", config.origin);
  } catch (error) {
    return finish(
      error instanceof GoogleAccountMismatch ? "account" : "error",
      config.origin,
    );
  }
}
