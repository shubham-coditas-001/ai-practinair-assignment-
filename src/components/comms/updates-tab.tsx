import type { Audience } from "@prisma/client";
import { Megaphone } from "lucide-react";
import { EmptyState } from "@/components/shared/states";
import { userCtx } from "@/lib/ctx";
import { formatDateTime } from "@/lib/time";
import { aiEnabled } from "@/server/ai/service";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { listTemplates, listUpdates, subscriberIds } from "@/server/comms/service";
import type { TemplateVars } from "@/server/comms/templates";
import { nextUpdateDue } from "@/server/incidents/cadence";
import { isBackward, TRANSITIONS } from "@/server/incidents/rules";
import { loadIncident } from "@/server/incidents/service";
import { UpdateComposer } from "./update-composer";
import { UpdateItem } from "./update-item";

/** Async Server Component owned by MOD-09. Loads its own data. */
export async function UpdatesTab({ incidentId }: { incidentId: string }) {
  const ctx = userCtx(await requirePageUser());
  const [access, updates] = await Promise.all([loadIncident(ctx, incidentId), listUpdates(ctx, incidentId)]);
  return (
    <div className="space-y-6">
      {can(ctx.actor, "update.publish", access) ? (
        <Composer incidentId={incidentId} />
      ) : (
        <p className="text-muted-foreground text-sm">Only the Incident Commander, the Comms Lead and Admins can publish updates.</p>
      )}
      <section aria-labelledby="update-history" className="space-y-3">
        <h2 id="update-history" className="text-lg font-semibold">Published updates</h2>
        {updates.length === 0 ? (
          <EmptyState title="No updates yet" icon={<Megaphone className="size-6" aria-hidden />}>
            <p>Let people know you&apos;re on it.</p>
          </EmptyState>
        ) : (
          <ol className="space-y-3">
            {updates.map((u) => <li key={u.id}><UpdateItem update={u} timeZone={ctx.actor.timezone} /></li>)}
          </ol>
        )}
      </section>
    </div>
  );
}

async function Composer({ incidentId }: { incidentId: string }) {
  const ctx = userCtx(await requirePageUser());
  const { incident, icId } = await loadIncident(ctx, incidentId);
  const count = async (a: Audience) => (await subscriberIds(ctx, incidentId, a)).length;
  const [templates, services, internal, outside] = await Promise.all([
    listTemplates(ctx),
    ctx.db.service.findMany({
      where: { incidents: { some: { incidentId } } }, orderBy: { name: "asc" }, select: { name: true, customerFacing: true },
    }),
    count("internal"),
    count("stakeholders"),
  ]);
  const due = nextUpdateDue(incident.severity, ctx.now());
  const vars = (publicOnly: boolean): TemplateVars => ({
    service: services.filter((s) => !publicOnly || s.customerFacing).map((s) => s.name).join(", "),
    impact: incident.customerImpact,
    next_update: due ? `by ${formatDateTime(due, "UTC")} UTC` : "when we have more to share",
  });
  // Moving back and resolving need more input, so they stay in the incident header.
  const nextStatuses = can(ctx.actor, "incident.command", { icId }) && incident.status !== "resolved"
    ? TRANSITIONS[incident.status].filter((s) => !isBackward(incident.status, s)).filter((s) => s !== "resolved")
    : [];
  return (
    <UpdateComposer
      incidentId={incidentId} status={incident.status} templates={templates} nextStatuses={nextStatuses} aiEnabled={aiEnabled()}
      vars={{ internal: vars(false), stakeholders: vars(false), public: vars(true) }}
      recipients={{ internal, stakeholders: outside, public: outside }}
    />
  );
}
