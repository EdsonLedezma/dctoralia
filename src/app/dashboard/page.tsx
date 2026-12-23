import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CalendarSubscription } from "~/components/appointments/calendar-subscription";
import { DoctorOverview } from "~/components/operations/doctor-overview";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { resolveWorkspaceContext } from "~/server/domain/workspaces/workspace-context";
export default async function Page() {
  const session = await auth();
  let calendarSubscription = false;
  if (session?.user.role === "DOCTOR") {
    const workspace = await resolveWorkspaceContext(
      db,
      session.user.id,
      (await cookies()).get("dopilot-workspace")?.value,
    );
    if (workspace?.membershipRole === "RECEPTIONIST")
      redirect("/dashboard/appointments");
    calendarSubscription = Boolean(workspace);
  }
  return (
    <DoctorOverview
      calendarAction={calendarSubscription ? <CalendarSubscription /> : null}
    />
  );
}
