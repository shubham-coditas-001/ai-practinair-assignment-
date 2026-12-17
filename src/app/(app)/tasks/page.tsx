import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { TaskRows } from "@/components/tasks/task-rows";
import { toRow } from "@/components/tasks/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { userCtx } from "@/lib/ctx";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { listAssignableUsers, listMyTasks } from "@/server/tasks/service";

export const metadata: Metadata = { title: "My tasks" };

export default async function MyTasksPage() {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const canEdit = can(user, "respond");
  const [tasks, users] = await Promise.all([listMyTasks(ctx, user.id), canEdit ? listAssignableUsers(ctx) : []]);
  const now = ctx.now().getTime();
  const soon = now + 48 * 3600_000;
  const due = (t: (typeof tasks)[number]) => t.dueAt?.getTime() ?? Infinity;
  const groups = [
    { label: "Overdue", tasks: tasks.filter((t) => due(t) < now) },
    { label: "Due soon", tasks: tasks.filter((t) => due(t) >= now && due(t) <= soon) },
    { label: "Later", tasks: tasks.filter((t) => due(t) > soon) },
  ].filter((g) => g.tasks.length);
  return (
    <>
      <PageHeader title="My tasks" description="Your open tasks and follow-ups across all incidents." />
      {!groups.length && <EmptyState title="Nothing on your list"><p>Tasks assigned to you appear here.</p></EmptyState>}
      {groups.map((g) => (
        <Card key={g.label}>
          <CardHeader><CardTitle>{g.label} ({g.tasks.length})</CardTitle></CardHeader>
          <CardContent><TaskRows tasks={g.tasks.map(toRow)} users={users} canEdit={canEdit} timeZone={user.timezone} label={g.label} /></CardContent>
        </Card>
      ))}
    </>
  );
}
