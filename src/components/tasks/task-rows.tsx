"use client";

import { ExternalLink, Trash2 } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { SeverityBadge, StatusBadge } from "@/components/shared/badges";
import { RelativeTime } from "@/components/shared/time";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ActionResult } from "@/lib/action";
import { formatDuration } from "@/lib/time";
import { cn } from "@/lib/utils";
import { deleteTaskAction, setTaskStatusAction, updateTaskAction } from "./actions";
import type { TaskRowData, UserOption } from "./types";

function Due({ task, timeZone }: { task: TaskRowData; timeZone: string }) {
  if (!task.dueAt) return null;
  const late = task.status === "done" ? 0 : Date.now() - new Date(task.dueAt).getTime();
  if (late > 0) return <span className="text-destructive text-xs font-medium" suppressHydrationWarning>Overdue by {formatDuration(late)}</span>;
  return <span className="text-muted-foreground text-xs">Due <RelativeTime iso={task.dueAt} timeZone={timeZone} /></span>;
}

function Row({ task: saved, users, canEdit, timeZone }: { task: TaskRowData; users: UserOption[]; canEdit: boolean; timeZone: string }) {
  const [task, apply] = useOptimistic(saved, (t, change: Partial<TaskRowData>) => ({ ...t, ...change }));
  const [, start] = useTransition();
  /** Shows the change at once. If it fails, the saved value returns by itself. */
  const save = (change: Partial<TaskRowData>, action: () => Promise<ActionResult<void>>, done?: string) =>
    start(async () => {
      apply(change);
      const r = await action();
      if (!r.ok) toast.error(r.message);
      else if (done) toast.success(done);
    });
  const setStatus = (status: TaskRowData["status"]) => save({ status }, () => setTaskStatusAction({ taskId: task.id, status }));
  // The owner may have been deactivated since; keep showing the name.
  const owners = users.some((u) => u.id === task.owner.id) ? users : [task.owner, ...users];

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
      {canEdit && <Checkbox checked={task.status === "done"} onCheckedChange={(v) => setStatus(v ? "done" : "todo")} aria-label={`Mark "${task.title}" done`} />}
      <div className="min-w-48 flex-1">
        <p className={cn("break-words", task.status === "done" && "text-muted-foreground line-through")}>{task.title}</p>
        <div className="flex flex-wrap items-center gap-2">
          {task.incident && (
            <>
              <SeverityBadge severity={task.incident.severity} />
              <Link href={`/incidents/${task.incident.number}`} className="text-xs underline">INC-{task.incident.number} {task.incident.title}</Link>
            </>
          )}
          <Due task={task} timeZone={timeZone} />
          {task.externalUrl && (
            <a href={task.externalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs underline">Ticket <ExternalLink className="size-3" aria-hidden /></a>
          )}
        </div>
      </div>
      {canEdit ? (
        <>
          <Select value={task.status} onValueChange={(v) => setStatus(v as TaskRowData["status"])}>
            <SelectTrigger size="sm" className="w-32" aria-label={`Status of "${task.title}"`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todo">To do</SelectItem>
              <SelectItem value="in_progress">In progress</SelectItem>
              <SelectItem value="done">Done</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={task.owner.id}
            onValueChange={(ownerId) => save({ owner: owners.find((u) => u.id === ownerId)! }, () => updateTaskAction({ taskId: task.id, ownerId }), "Owner changed")}
          >
            <SelectTrigger size="sm" className="w-36" aria-label={`Owner of "${task.title}"`}><SelectValue /></SelectTrigger>
            <SelectContent>{owners.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}</SelectContent>
          </Select>
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="ghost" size="icon" aria-label={`Delete "${task.title}"`}><Trash2 /></Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this task?</AlertDialogTitle>
                <AlertDialogDescription>“{task.title}” leaves the list. The timeline keeps a record of it.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => save({}, () => deleteTaskAction({ taskId: task.id }), "Task deleted")}>Delete task</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : (
        <>
          <StatusBadge status={task.status} />
          <span className="text-muted-foreground">{task.owner.name}</span>
        </>
      )}
    </li>
  );
}

export function TaskRows({ tasks, users, canEdit, timeZone, label }: { tasks: TaskRowData[]; users: UserOption[]; canEdit: boolean; timeZone: string; label: string }) {
  return (
    <ul aria-label={label} className="divide-y">
      {tasks.map((t) => <Row key={t.id} task={t} users={users} canEdit={canEdit} timeZone={timeZone} />)}
    </ul>
  );
}
