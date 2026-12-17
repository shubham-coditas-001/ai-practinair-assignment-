import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { SeverityBadge, StatusBadge } from "@/components/shared/badges";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { DurationTimer, RelativeTime } from "@/components/shared/time";
import { AutoRefresh } from "@/components/situation/live-provider";
import { Section } from "@/components/situation/section";
import { TaskRows } from "@/components/tasks/task-rows";
import { toRow } from "@/components/tasks/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { userCtx } from "@/lib/ctx";
import { cn } from "@/lib/utils";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { getHomeOverview, getOnCallNow } from "@/server/situation/service";
import { listAssignableUsers, listMyTasks } from "@/server/tasks/service";

const BORDER = { SEV1: "border-t-sev1", SEV2: "border-t-sev2", SEV3: "border-t-sev3", SEV4: "border-t-sev4" };

async function Situation() {
  const user = await requirePageUser();
  const { incidents, alerts, alertCount, daysSinceMajor } = await getHomeOverview(userCtx(user));
  return (
    <div className="space-y-6">
      <section className="space-y-3" aria-labelledby="active-incidents">
        <h2 id="active-incidents" className="text-lg font-semibold">Active incidents ({incidents.length})</h2>
        {!incidents.length && (
          <EmptyState title={alertCount ? "No active incidents" : "All systems normal"} icon={<CircleCheck className="text-success size-8" aria-hidden />}>
            {daysSinceMajor !== null && <p>{daysSinceMajor} {daysSinceMajor === 1 ? "day" : "days"} since the last SEV1 or SEV2.</p>}
          </EmptyState>
        )}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {incidents.map((i) => (
            <Card key={i.id} className={cn("border-t-4", BORDER[i.severity])}>
              <CardHeader>
                <CardTitle className="break-words"><Link href={`/incidents/${i.number}`} className="underline-offset-4 hover:underline">INC-{i.number} {i.title}</Link></CardTitle>
                <CardAction><SeverityBadge severity={i.severity} /></CardAction>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={i.status} />
                  <DurationTimer from={i.startedAt.toISOString()} />
                  {i.updateOverdue && <Badge variant="destructive">Update overdue</Badge>}
                </div>
                <p className="text-muted-foreground">IC: {i.ic ?? "Not assigned"}{i.services.length > 0 && ` · ${i.services.join(", ")}`}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
      <Card>
        <CardHeader>
          <CardTitle>Open alerts ({alertCount})</CardTitle>
          <CardAction><Button asChild variant="ghost" size="sm"><Link href="/alerts">All alerts</Link></Button></CardAction>
        </CardHeader>
        <CardContent>
          {!alerts.length && <p className="text-muted-foreground">No open alerts.</p>}
          <ul className="divide-y">
            {alerts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
                <SeverityBadge severity={a.severity} />
                <Link href={`/alerts?alert=${a.id}`} className="min-w-40 flex-1 break-words underline-offset-4 hover:underline">{a.title}</Link>
                <span className="text-muted-foreground">{a.service.name}{a.count > 1 && ` · ×${a.count}`}</span>
                <StatusBadge status={a.status} />
                <span className="text-muted-foreground text-xs"><RelativeTime iso={a.lastSeenAt.toISOString()} timeZone={user.timezone} /></span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

async function OnCallCard() {
  const user = await requirePageUser();
  const rows = await getOnCallNow(userCtx(user));
  return (
    <Card>
      <CardHeader>
        <CardTitle>On call now</CardTitle>
        <CardAction><Button asChild variant="ghost" size="sm"><Link href="/oncall">Schedules</Link></Button></CardAction>
      </CardHeader>
      <CardContent>
        {!rows.length && <p className="text-muted-foreground">No on-call schedules yet.</p>}
        <ul className="divide-y">
          {rows.map(({ team, onCall }) => (
            <li key={team.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{team.name}</span>
              {onCall ? (
                <span><span className="font-medium">{onCall.user.name}</span> <span className="text-muted-foreground text-xs">until <RelativeTime iso={onCall.until.toISOString()} timeZone={user.timezone} /></span></span>
              ) : (
                <span className="text-destructive font-medium">Nobody on call</span>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

async function MyTasksCard() {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const canEdit = can(user, "respond");
  const [tasks, users] = await Promise.all([listMyTasks(ctx, user.id), canEdit ? listAssignableUsers(ctx) : []]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>My open tasks ({tasks.length})</CardTitle>
        <CardAction><Button asChild variant="ghost" size="sm"><Link href="/tasks">All my tasks</Link></Button></CardAction>
      </CardHeader>
      <CardContent>
        {tasks.length ? (
          <TaskRows tasks={tasks.slice(0, 5).map(toRow)} users={users} canEdit={canEdit} timeZone={user.timezone} label="My open tasks" />
        ) : (
          <p className="text-muted-foreground">Nothing assigned to you.</p>
        )}
      </CardContent>
    </Card>
  );
}

export default function HomePage() {
  return (
    <>
      <AutoRefresh everyMs={15_000} />
      <PageHeader title="Home" description="What is broken now, and who is on it." />
      <Section name="Incidents and alerts"><Situation /></Section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section name="On call"><OnCallCard /></Section>
        <Section name="My tasks"><MyTasksCard /></Section>
      </div>
    </>
  );
}
