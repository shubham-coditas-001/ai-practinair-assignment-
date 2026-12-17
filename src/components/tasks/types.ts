import type { TaskStatus } from "@prisma/client";

export type UserOption = { id: string; name: string };
export type TaskRowData = {
  id: string; title: string; status: TaskStatus; owner: UserOption; dueAt: string | null; externalUrl: string | null;
  incident?: { number: number; title: string; severity: string };
};

/** Dates become strings, so rows can be passed to client components. */
export function toRow(t: Omit<TaskRowData, "dueAt"> & { dueAt: Date | null }): TaskRowData {
  return {
    id: t.id, title: t.title, status: t.status, owner: t.owner, dueAt: t.dueAt?.toISOString() ?? null, externalUrl: t.externalUrl,
    incident: t.incident && { number: t.incident.number, title: t.incident.title, severity: t.incident.severity },
  };
}
