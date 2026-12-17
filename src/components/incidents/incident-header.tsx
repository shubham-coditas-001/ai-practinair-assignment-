import { SeverityBadge, StatusBadge } from "@/components/shared/badges";
import { DurationTimer, RelativeTime } from "@/components/shared/time";
import { Badge } from "@/components/ui/badge";
import { userCtx } from "@/lib/ctx";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { getAssignees, getIncident } from "@/server/incidents/queries";
import { isMajor, ROLE_LABEL } from "@/server/incidents/rules";
import { postmortemDueAt } from "@/server/postmortem/due";
import { IncidentControls } from "./incident-controls";
import { Responders, RoleSlot } from "./people";

const BORDER = { SEV1: "border-t-sev1", SEV2: "border-t-sev2", SEV3: "border-t-sev3", SEV4: "border-t-sev4" };

/** Async Server Component owned by MOD-06. Loads its own data. */
export async function IncidentHeader({ incidentId }: { incidentId: string }) {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const incident = await getIncident(ctx, incidentId);
  const holder = (role: string) => {
    const r = incident.roles.find((x) => x.role === role);
    return r ? { id: r.userId, name: r.user.name } : null;
  };
  const ic = holder("IC");
  const canRespond = can(user, "respond");
  const canCommand = can(user, "incident.command", { icId: ic?.id });
  const [assignees, tasks, icUser] = await Promise.all([
    canRespond ? getAssignees(ctx) : { users: [], teams: [] },
    canCommand
      ? ctx.db.task.findMany({ where: { incidentId, status: { not: "done" }, isFollowUp: false, deletedAt: null }, select: { id: true, title: true } })
      : [],
    ic && ctx.db.user.findUnique({ where: { id: ic.id }, select: { timezone: true } }),
  ]);
  const open = incident.status !== "resolved";
  const major = isMajor(incident.severity);
  const due = open ? incident.nextUpdateDueAt : null;
  const overdue = !!due && due < ctx.now();
  // Someone with a named role is not listed again as a responder.
  const named = new Set(incident.roles.filter((r) => r.role !== "RESPONDER").map((r) => r.userId));
  const responders = incident.roles.filter((r) => r.role === "RESPONDER" && !named.has(r.userId)).map((r) => ({ id: r.userId, name: r.user.name }));

  return (
    <section aria-label="Incident summary" className={cn("bg-background sticky top-14 z-10 space-y-3 rounded-lg border border-t-4 p-4", BORDER[incident.severity])}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
            <SeverityBadge severity={incident.severity} />
            <span className="text-muted-foreground font-mono text-base">INC-{incident.number}</span>
            <span className="min-w-0 break-words">{incident.title}</span>
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <StatusBadge status={incident.status} />
            {incident.mitigatedAt && open && <Badge variant="outline">Mitigated</Badge>}
            <span>
              <span className="sr-only">Duration: </span>
              <DurationTimer from={incident.declaredAt.toISOString()} to={incident.resolvedAt?.toISOString()} />
            </span>
            {due && (
              <span className={overdue ? "text-destructive font-medium" : "text-muted-foreground"}>
                {overdue ? "Update overdue, was due " : "Next update due "}<RelativeTime iso={due.toISOString()} timeZone={user.timezone} />
              </span>
            )}
            {incident.warRoomUrl && <a className="underline" href={incident.warRoomUrl} target="_blank" rel="noreferrer">War room</a>}
          </div>
        </div>
        {canRespond && (
          <IncidentControls
            incident={{
              id: incident.id, version: incident.version, status: incident.status, severity: incident.severity, title: incident.title,
              description: incident.description, customerImpact: incident.customerImpact, warRoomUrl: incident.warRoomUrl ?? "",
              startedAt: formatDateTime(incident.startedAt, user.timezone), mitigated: !!incident.mitigatedAt,
            }}
            canCommand={canCommand} canRevert={can(user, "incident.revert", { icId: ic?.id })} missingIc={major && !ic} tasks={tasks}
            postmortemDue={major ? formatDateTime(postmortemDueAt(ctx.now(), icUser?.timezone ?? user.timezone), user.timezone) : null}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        {(["IC", "COMMS", "SCRIBE"] as const).map((role) => (
          <RoleSlot
            key={role} incidentId={incident.id} role={role} label={ROLE_LABEL[role]} holder={holder(role)} users={assignees.users} me={user.id}
            editable={canCommand && open} required={role === "IC" && major && open}
          />
        ))}
        <Responders
          incidentId={incident.id} people={responders} users={assignees.users} teams={assignees.teams} me={user.id}
          canAdd={canRespond && open} canRemove={canCommand && open}
        />
      </div>
    </section>
  );
}
