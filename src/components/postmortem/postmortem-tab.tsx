import Link from "next/link";
import { Check, Circle } from "lucide-react";
import { StatusBadge } from "@/components/shared/badges";
import { Markdown } from "@/components/shared/markdown";
import { EmptyState } from "@/components/shared/states";
import { RelativeTime } from "@/components/shared/time";
import { FollowUpList } from "@/components/tasks/follow-up-list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { userCtx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { formatDateTime, formatDuration } from "@/lib/time";
import { aiEnabled } from "@/server/ai/service";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { SECTIONS, type Section, type SectionKey } from "@/server/postmortem/sections";
import { getPostmortem, type PostmortemView } from "@/server/postmortem/service";
import { CategorySelect, CommentForm, MoveButton, NoActionForm, RequestPostmortem, ResolveComment } from "./controls";
import { SectionEditor } from "./section-editor";

const AI_SECTIONS: Partial<Record<SectionKey, "summary" | "root_cause">> = { summary: "summary", rootCause: "root_cause" };

/** Async Server Component owned by MOD-11. Loads its own data. */
export async function PostmortemTab({ incidentId }: { incidentId: string }) {
  const user = await requirePageUser();
  const pm = await getPostmortem(userCtx(user), { incidentId });
  if (!pm) return <NoPostmortem incidentId={incidentId} canStart={can(user, "respond")} />;
  const published = pm.status === "published";
  const ai = pm.canEdit && aiEnabled();
  const missing = new Set(pm.missing.map((m) => m.section));
  const isDone = (s: Section) => !missing.has(s.id) && (!!s.auto || s.fields.some((f) => pm.content[f.key]?.trim()));
  const openComments = pm.comments.filter((c) => !c.resolvedAt).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <StatusBadge status={pm.status} />
          <span>Owner: {pm.owner.name}</span>
          {published && pm.publishedAt ? (
            <span className="text-muted-foreground">First published {formatDateTime(pm.publishedAt, user.timezone)}</span>
          ) : (
            <span className={pm.overdue ? "text-destructive font-medium" : "text-muted-foreground"}>
              {pm.overdue ? "Overdue: was due" : "Due"} {formatDateTime(pm.dueAt, user.timezone)}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button asChild size="sm" variant="outline"><a href={`/postmortems/${pm.id}/export`} download>Export Markdown</a></Button>
          {pm.canPublish && pm.status !== "draft" && (
            <MoveButton postmortemId={pm.id} to="draft" variant="outline" success="Back in draft">{published ? "Reopen" : "Back to draft"}</MoveButton>
          )}
          {pm.canPublish && pm.status === "draft" && <MoveButton postmortemId={pm.id} to="in_review" success="Ready for review">Request review</MoveButton>}
          {pm.canPublish && pm.status === "in_review" && <MoveButton postmortemId={pm.id} to="published" success="Postmortem published">Publish</MoveButton>}
        </div>
      </div>

      {!published && (
        <Alert>
          <AlertTitle>Postmortems are blameless</AlertTitle>
          <AlertDescription>Assume everyone acted reasonably with what they knew.</AlertDescription>
        </Alert>
      )}
      {pm.status === "in_review" && (pm.missing.length > 0 || openComments > 0) && (
        <Alert>
          <AlertTitle>Before publishing</AlertTitle>
          <AlertDescription>
            {pm.missing.length > 0 && (
              <p>Still missing: {pm.missing.map((m, n) => <span key={m.section}>{n > 0 && ", "}<a className="underline" href={`#pm-section-${m.section}`}>{m.label}</a></span>)}.</p>
            )}
            {openComments > 0 && <p>{openComments} unresolved {openComments === 1 ? "comment" : "comments"}. You can still publish.</p>}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[11rem_minmax(0,1fr)] xl:grid-cols-[11rem_minmax(0,1fr)_18rem]">
        <nav aria-label="Postmortem sections" className="hidden lg:block print:hidden">
          <ul className="sticky top-4 space-y-1 text-sm">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#pm-section-${s.id}`} className="flex items-center gap-2 py-1 hover:underline">
                  {isDone(s) ? <Check className="text-success size-4" aria-label="Filled in" /> : <Circle className="text-muted-foreground size-4" aria-label="Empty" />}
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="max-w-[72ch] space-y-8">
          {SECTIONS.map((s) => (
            <section key={s.id} id={`pm-section-${s.id}`} aria-labelledby={`pm-title-${s.id}`} className="scroll-mt-4 space-y-3">
              <h3 id={`pm-title-${s.id}`} className="flex items-center gap-2 text-lg font-semibold">
                {s.title}{s.auto && s.auto !== "actions" && <Badge variant="secondary">Auto-filled</Badge>}
              </h3>
              {s.auto === "duration" && <Durations pm={pm} />}
              {s.auto === "timeline" && <KeyEvents pm={pm} timeZone={user.timezone} />}
              {s.auto === "actions" && (
                <>
                  <FollowUpList incidentId={incidentId} />
                  {pm.incident.tasks.length === 0 && (pm.canEdit
                    ? <NoActionForm postmortemId={pm.id} reason={pm.noActionReason} />
                    : pm.noActionReason && <p>No action needed: {pm.noActionReason}</p>)}
                </>
              )}
              {s.id === "rootCause" && (pm.canEdit
                ? <CategorySelect postmortemId={pm.id} value={pm.incident.rootCauseCategory} />
                : pm.incident.rootCauseCategory && <p className="text-sm">Category: {pm.incident.rootCauseCategory}</p>)}
              {s.fields.map((f) => {
                const section = ai ? AI_SECTIONS[f.key] : undefined;
                if (pm.canEdit)
                  return <SectionEditor key={f.key} postmortemId={pm.id} field={f} stored={pm.content[f.key] ?? ""} ai={section && { incidentId, section }} />;
                const text = pm.content[f.key]?.trim();
                if (!text && s.auto && s.fields.length === 1) return null;
                return (
                  <div key={f.key} className="space-y-1">
                    {s.fields.length > 1 && <h4 className="font-medium">{f.label}</h4>}
                    {text ? <Markdown>{text}</Markdown> : <p className="text-muted-foreground">Not written.</p>}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
        <aside aria-label="Review comments" className="space-y-4 lg:col-start-2 xl:col-start-3 print:hidden">
          <h3 className="font-semibold">Comments ({openComments} open)</h3>
          {pm.comments.length === 0 && <p className="text-muted-foreground text-sm">No comments yet.</p>}
          <ul className="space-y-3">
            {pm.comments.map((c) => (
              <li key={c.id} className="space-y-1 rounded-lg border p-3 text-sm">
                <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-1 text-xs">
                  <span>{c.author.name} on {SECTIONS.find((s) => s.id === c.section)?.title ?? c.section}</span>
                  <RelativeTime iso={c.createdAt.toISOString()} timeZone={user.timezone} />
                </div>
                <p className={c.resolvedAt ? "text-muted-foreground whitespace-pre-wrap line-through" : "whitespace-pre-wrap"}>{c.body}</p>
                {pm.canComment && <ResolveComment commentId={c.id} resolved={!!c.resolvedAt} />}
              </li>
            ))}
          </ul>
          {pm.canComment && <CommentForm postmortemId={pm.id} />}
        </aside>
      </div>
    </div>
  );
}

async function NoPostmortem({ incidentId, canStart }: { incidentId: string; canStart: boolean }) {
  const incident = await prisma.incident.findFirst({ where: { id: incidentId, deletedAt: null }, select: { status: true } });
  if (incident?.status !== "resolved")
    return <EmptyState title="No postmortem yet">It is created when a SEV1 or SEV2 incident is resolved.</EmptyState>;
  return (
    <EmptyState title="This incident has no postmortem">
      <p>It is optional for SEV3 and SEV4.</p>
      {canStart && <RequestPostmortem incidentId={incidentId} />}
    </EmptyState>
  );
}

function Durations({ pm }: { pm: PostmortemView }) {
  const { metrics: m, durationMs } = pm.facts;
  const rows: [string, number | null][] = [
    ["Duration", durationMs], ["Time to detect", m.ttd], ["Time to acknowledge", m.tta], ["Time to mitigate", m.ttm], ["Time to resolve", m.ttr],
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {rows.map(([label, ms]) => (
        <div key={label}><dt className="text-muted-foreground text-xs">{label}</dt><dd className="font-medium tabular-nums">{ms === null ? "–" : formatDuration(ms)}</dd></div>
      ))}
    </dl>
  );
}

function KeyEvents({ pm, timeZone }: { pm: PostmortemView; timeZone: string }) {
  if (!pm.facts.timeline.length) return <p className="text-muted-foreground">No key events.</p>;
  return (
    <>
      <ol className="space-y-2 text-sm">
        {pm.facts.timeline.map((e, n) => (
          <li key={n} className="grid gap-x-3 sm:grid-cols-[9rem_1fr]">
            <time dateTime={e.at} className="text-muted-foreground tabular-nums">{formatDateTime(new Date(e.at), timeZone)}</time>
            <span className={e.highlighted ? "font-medium break-words" : "break-words"}>{e.text}</span>
          </li>
        ))}
      </ol>
      <p className="text-muted-foreground text-xs print:hidden">
        Highlights and key events. <Link href={`/incidents/${pm.incident.number}/timeline`} className="underline">Open the full timeline</Link>
      </p>
    </>
  );
}
