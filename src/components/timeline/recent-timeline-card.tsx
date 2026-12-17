import { EmptyState } from "@/components/shared/states";
import { RelativeTime } from "@/components/shared/time";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { userCtx } from "@/lib/ctx";
import { requirePageUser } from "@/server/auth/session";
import { listEvents } from "@/server/timeline/service";
import { EventIcon } from "./event-icon";

/** Async Server Component owned by MOD-10. Loads its own data. */
export async function RecentTimelineCard({ incidentId }: { incidentId: string }) {
  const user = await requirePageUser();
  const events = (await listEvents(userCtx(user), incidentId, { latest: 6 })).reverse();
  return (
    <Card>
      <CardHeader><CardTitle>Recent timeline</CardTitle></CardHeader>
      <CardContent>
        {events.length === 0 ? <EmptyState title="Nothing has happened yet." /> : (
          <ul className="space-y-3 text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex gap-3">
                <EventIcon group={e.group} />
                <span className="line-clamp-2 min-w-0 flex-1 break-words">{e.text}</span>
                <span className="text-muted-foreground shrink-0 text-xs"><RelativeTime iso={e.occurredAt} timeZone={user.timezone} /></span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
