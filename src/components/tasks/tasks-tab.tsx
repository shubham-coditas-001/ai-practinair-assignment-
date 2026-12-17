import { RelativeTime } from "@/components/shared/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { userCtx } from "@/lib/ctx";
import { cn } from "@/lib/utils";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { listAssignableUsers, listDecisions, listTasks } from "@/server/tasks/service";
import { AddTask } from "./add-task";
import { FollowUpList } from "./follow-up-list";
import { LogDecision } from "./log-decision";
import { TaskRows } from "./task-rows";
import { toRow } from "./types";

/** Async Server Component owned by MOD-08. Loads its own data. */
export async function TasksTab({ incidentId }: { incidentId: string }) {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const canEdit = can(user, "respond");
  const [tasks, decisions, users] = await Promise.all([
    listTasks(ctx, { incidentId, followUps: false }),
    listDecisions(ctx, incidentId),
    canEdit ? listAssignableUsers(ctx) : [],
  ]);
  const group = (status: string, label: string) => {
    const rows = tasks.filter((t) => t.status === status).map(toRow);
    return { count: rows.length, label: `${label} (${rows.length})`, list: <TaskRows tasks={rows} users={users} canEdit={canEdit} timeZone={user.timezone} label={label} /> };
  };
  const done = group("done", "Done");

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>Tasks</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {canEdit && <AddTask incidentId={incidentId} users={users} meId={user.id} />}
            {!tasks.length && <p className="text-muted-foreground">No tasks yet.{canEdit && " Add the first action above."}</p>}
            {[group("in_progress", "In progress"), group("todo", "To do")].map((g) => g.count > 0 && (
              <section key={g.label}><h3 className="font-medium">{g.label}</h3>{g.list}</section>
            ))}
            {done.count > 0 && (
              <Collapsible>
                <CollapsibleTrigger asChild><Button variant="ghost" size="sm">{done.label}</Button></CollapsibleTrigger>
                <CollapsibleContent>{done.list}</CollapsibleContent>
              </Collapsible>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Follow-ups</CardTitle></CardHeader>
          <CardContent><FollowUpList incidentId={incidentId} /></CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Decisions</CardTitle>
          {canEdit && <CardAction><LogDecision incidentId={incidentId} /></CardAction>}
        </CardHeader>
        <CardContent>
          {!decisions.length && <p className="text-muted-foreground">No decisions logged yet.</p>}
          <ul className="space-y-3">
            {decisions.map((d) => (
              <li key={d.id} className={cn("rounded-md border p-3", d.supersededBy && "text-muted-foreground")}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold break-words">{d.decision}</p>
                  {d.supersededBy ? <Badge variant="outline">Replaced</Badge> : canEdit && <LogDecision incidentId={incidentId} replaces={{ id: d.id, decision: d.decision }} />}
                </div>
                <p className="break-words whitespace-pre-line">Why: {d.rationale}</p>
                <p className="text-muted-foreground text-xs">
                  {d.madeBy.name} · <RelativeTime iso={d.madeAt.toISOString()} timeZone={user.timezone} />
                  {d.supersedesId && <> · Replaces “{decisions.find((o) => o.id === d.supersedesId)?.decision}”</>}
                </p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
