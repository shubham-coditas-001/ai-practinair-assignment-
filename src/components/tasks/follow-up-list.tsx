import { userCtx } from "@/lib/ctx";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { listAssignableUsers, listTasks } from "@/server/tasks/service";
import { AddTask } from "./add-task";
import { TaskRows } from "./task-rows";
import { toRow } from "./types";

/** Follow-ups of one incident with add, complete and reassign. Used here and in the postmortem. */
export async function FollowUpList({ incidentId }: { incidentId: string }) {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const canEdit = can(user, "respond");
  const [tasks, users] = await Promise.all([listTasks(ctx, { incidentId, followUps: true }), canEdit ? listAssignableUsers(ctx) : []]);
  return (
    <div className="space-y-3">
      {canEdit && <AddTask incidentId={incidentId} users={users} meId={user.id} followUp />}
      {tasks.length ? (
        <TaskRows tasks={tasks.map(toRow)} users={users} canEdit={canEdit} timeZone={user.timezone} label="Follow-ups" />
      ) : (
        <p className="text-muted-foreground">No follow-ups yet.</p>
      )}
    </div>
  );
}
