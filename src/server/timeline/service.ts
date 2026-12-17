import type { Prisma } from "@prisma/client";
import { inTx, type Ctx } from "@/lib/ctx";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { emitHint } from "@/lib/realtime";
import { assertCan } from "@/server/auth/permissions";
import { describeEvent, groupOf, type EventGroup } from "./describe";
import { EVENTS, type EventPayload, type EventType } from "./events";

/**
 * Writes history. Must run in the same transaction as the change it describes (use inTx).
 * Repeats of one alert update its single "alert.linked" entry instead of adding more.
 */
export async function recordEvent<T extends EventType>(
  ctx: Ctx,
  e: { incidentId: string; type: T; payload: EventPayload<T>; occurredAt?: Date },
) {
  const payload = EVENTS[e.type].parse(e.payload);
  if (e.type === "alert.linked") {
    const existing = await ctx.db.timelineEvent.findFirst({
      where: { incidentId: e.incidentId, type: e.type, payload: { path: ["alertId"], equals: (payload as { alertId: string }).alertId } },
    });
    if (existing) {
      await ctx.db.timelineEvent.update({ where: { id: existing.id }, data: { payload } });
      await emitHint(ctx.db, { incidentId: e.incidentId, type: e.type });
      return existing.id;
    }
  }
  const row = await ctx.db.timelineEvent.create({
    data: { incidentId: e.incidentId, type: e.type, actorId: ctx.actor?.id, payload, occurredAt: e.occurredAt ?? ctx.now() },
  });
  await emitHint(ctx.db, { incidentId: e.incidentId, type: e.type });
  return row.id;
}

/** A note saved this long after it happened is marked "added later". */
const LATE_MS = 60_000;

const noteText = (value: string) => {
  const text = value.trim();
  if (!text) throw new ValidationError("Write something first.", { text: "Write something first." });
  return text;
};

async function requireIncident(ctx: Ctx, id: string) {
  const row = await ctx.db.incident.findFirst({ where: { id, deletedAt: null }, select: { id: true, number: true, title: true, severity: true } });
  if (!row) throw new NotFoundError("Incident not found.");
  return row;
}

export async function addNote(ctx: Ctx, i: { incidentId: string; text: string; occurredAt?: Date; highlighted?: boolean }): Promise<string> {
  assertCan(ctx.actor, "respond");
  const text = noteText(i.text);
  if (i.occurredAt && i.occurredAt > ctx.now())
    throw new ValidationError("The time cannot be in the future.", { occurredAt: "The time cannot be in the future." });
  return inTx(ctx, async (c) => {
    await requireIncident(c, i.incidentId);
    const now = c.now();
    const id = await recordEvent(c, { incidentId: i.incidentId, type: "note.added", payload: { text }, occurredAt: i.occurredAt ?? now });
    // createdAt comes from the injected clock, so "added later" compares like with like.
    await c.db.timelineEvent.update({ where: { id }, data: { createdAt: now, highlighted: i.highlighted ?? false } });
    return id;
  });
}

async function lockEvent(c: Ctx, eventId: string) {
  await c.db.$queryRaw`SELECT id FROM timeline_events WHERE id = ${eventId}::uuid FOR UPDATE`;
  const event = await c.db.timelineEvent.findFirst({ where: { id: eventId, incident: { deletedAt: null } } });
  if (!event || !visibleTo(c, event)) throw new NotFoundError("Timeline entry not found.");
  return event;
}

/** Only the author can edit a note. The earlier text is kept as a revision. */
export async function editNote(ctx: Ctx, i: { eventId: string; text: string }): Promise<void> {
  assertCan(ctx.actor, "respond");
  const text = noteText(i.text);
  await inTx(ctx, async (c) => {
    const event = await lockEvent(c, i.eventId);
    if (event.type !== "note.added") throw new ConflictError("Automatic entries cannot be edited.");
    if (!c.actor || event.actorId !== c.actor.id) throw new ForbiddenError("Only the author can edit a note.");
    if ((event.payload as { text: string }).text === text) return;
    await c.db.timelineEventRevision.create({
      data: { eventId: event.id, previousPayload: event.payload as Prisma.InputJsonValue, editedById: c.actor.id, editedAt: c.now() },
    });
    await c.db.timelineEvent.update({ where: { id: event.id }, data: { payload: { text } } });
    await emitHint(c.db, { incidentId: event.incidentId, type: "note.added" });
  });
}

export async function setHighlighted(ctx: Ctx, i: { eventId: string; highlighted: boolean }): Promise<void> {
  assertCan(ctx.actor, "respond");
  await inTx(ctx, async (c) => {
    const event = await lockEvent(c, i.eventId);
    await c.db.timelineEvent.update({ where: { id: event.id }, data: { highlighted: i.highlighted } });
    await emitHint(c.db, { incidentId: event.incidentId, type: "timeline.highlighted" });
  });
}

/** Internal updates are only for Responders and Admins. */
const visibleTo = (ctx: Ctx, e: { type: string; payload: unknown }) =>
  ctx.actor?.role !== "VIEWER" || e.type !== "update.published" || (e.payload as { audience: string }).audience !== "internal";

export type TimelineEntry = {
  id: string;
  type: string;
  group: EventGroup;
  text: string;
  actor: string | null;
  actorId: string | null;
  occurredAt: string;
  highlighted: boolean;
  addedLater: boolean;
  /** Set for notes only. */
  note: string | null;
  /** Earlier texts of an edited note, oldest first. */
  revisions: { text: string; editedAt: string }[];
};

/** Oldest first, by time and then insertion order. `latest` returns only the last n, still oldest first. */
export async function listEvents(
  ctx: Ctx, incidentId: string, o: { group?: EventGroup; highlighted?: boolean; latest?: number } = {},
): Promise<TimelineEntry[]> {
  assertCan(ctx.actor, "view");
  await requireIncident(ctx, incidentId);
  const rows = await ctx.db.timelineEvent.findMany({
    where: {
      incidentId, highlighted: o.highlighted,
      ...(ctx.actor?.role === "VIEWER" && {
        NOT: { AND: [{ type: "update.published" }, { payload: { path: ["audience"], equals: "internal" } }] },
      }),
    },
    include: { actor: { select: { name: true } }, revisions: { orderBy: { editedAt: "asc" } } },
    orderBy: [{ occurredAt: "desc" }, { seq: "desc" }],
    take: o.latest,
  });
  return rows.reverse().map((e) => {
    const note = e.type === "note.added" ? (e.payload as { text: string }).text : null;
    const actor = e.actor?.name ?? null;
    return {
      id: e.id, type: e.type, group: groupOf(e.type), text: describeEvent(e.type, e.payload, actor), actor, actorId: e.actorId,
      occurredAt: e.occurredAt.toISOString(), highlighted: e.highlighted, note,
      addedLater: note !== null && e.createdAt.getTime() - e.occurredAt.getTime() > LATE_MS,
      revisions: e.revisions.map((r) => ({ text: (r.previousPayload as { text: string }).text, editedAt: r.editedAt.toISOString() })),
    };
  }).filter((e) => !o.group || e.group === o.group);
}

/** What the reader may see, oldest first, with UTC times. */
export async function exportMarkdown(ctx: Ctx, incidentId: string): Promise<{ filename: string; markdown: string }> {
  const incident = await requireIncident(ctx, incidentId);
  const events = await listEvents(ctx, incidentId);
  const lines = [`# INC-${incident.number} ${incident.title}`, "", `Severity: ${incident.severity}. All times are UTC.`];
  let day = "";
  for (const e of events) {
    const d = e.occurredAt.slice(0, 10);
    if (d !== day) lines.push("", `## ${(day = d)}`, "");
    const marks = [e.highlighted && "highlight", e.addedLater && "added later", e.revisions.length && "edited"].filter(Boolean);
    lines.push(`- **${e.occurredAt.slice(11, 16)}** ${e.text.replace(/\s*\n\s*/g, "\n  ")}${marks.length ? ` _(${marks.join(", ")})_` : ""}`);
  }
  return { filename: `INC-${incident.number}-timeline.md`, markdown: lines.join("\n") + "\n" };
}
