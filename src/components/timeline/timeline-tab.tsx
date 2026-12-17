import { userCtx } from "@/lib/ctx";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { listEvents } from "@/server/timeline/service";
import { TimelineView } from "./timeline-view";

/** Async Server Component owned by MOD-10. Loads its own data. */
export async function TimelineTab({ incidentId }: { incidentId: string }) {
  const user = await requirePageUser();
  const events = await listEvents(userCtx(user), incidentId);
  return <TimelineView incidentId={incidentId} events={events} me={user.id} timeZone={user.timezone} canWrite={can(user, "respond")} />;
}
