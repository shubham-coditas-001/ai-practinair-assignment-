import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { userCtx } from "@/lib/ctx";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { listAssignableUsers, listTasks } from "@/server/tasks/service";
import { TaskRows } from "./task-rows";
import { toRow } from "./types";

/** Async Server Component owned by MOD-08. Loads its own data. */
export async function OpenTasksCard({ incidentId }: { incidentId: string }) {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const canEdit = can(user, "respond");
  const [all, users, incident] = await Promise.all([
    listTasks(ctx, { incidentId, followUps: false }),
    canEdit ? listAssignableUsers(ctx) : [],
    ctx.db.incident.findUniqueOrThrow({ where: { id: incidentId }, select: { number: true } }),
  ]);
  const open = all.filter((t) => t.status !== "done");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Open tasks ({open.length})</CardTitle>
        <CardAction><Button asChild variant="ghost" size="sm"><Link href={`/incidents/${incident.number}/tasks`}>All tasks</Link></Button></CardAction>
      </CardHeader>
      <CardContent>
        {open.length ? (
          <TaskRows tasks={open.slice(0, 5).map(toRow)} users={users} canEdit={canEdit} timeZone={user.timezone} label="Open tasks" />
        ) : (
          <p className="text-muted-foreground">No open tasks.</p>
        )}
      </CardContent>
    </Card>
  );
}
