import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { SeverityBadge, StatusBadge } from "@/components/shared/badges";
import { RelativeTime } from "@/components/shared/time";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { userCtx } from "@/lib/ctx";
import { formatDuration } from "@/lib/time";
import { requirePageUser } from "@/server/auth/session";
import { getBlastRadius, getIncidentOverview, getPossibleCauses, getSimilarIncidents } from "@/server/situation/service";

type Props = { incidentId: string };

function InfoCard({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
const None = ({ children }: { children: React.ReactNode }) => <p className="text-muted-foreground">{children}</p>;

export async function AffectedServicesCard({ incidentId }: Props) {
  const { services } = await getIncidentOverview(userCtx(await requirePageUser()), incidentId);
  return (
    <InfoCard title="Affected services">
      {!services.length && <None>No services are linked.</None>}
      <ul className="divide-y">
        {services.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <Link href={`/services/${s.key}`} className="font-medium underline-offset-4 hover:underline">{s.name}</Link>
              <p className="text-muted-foreground text-xs">{s.team.name} · {s.tier} tier</p>
            </div>
            {s.runbookUrl ? (
              <a href={s.runbookUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">Runbook<span className="sr-only"> for {s.name}, opens in a new tab</span> <ExternalLink className="size-3.5" aria-hidden /></a>
            ) : (
              <span className="text-muted-foreground">No runbook</span>
            )}
          </li>
        ))}
      </ul>
    </InfoCard>
  );
}

export async function PossibleCausesCard({ incidentId }: Props) {
  const user = await requirePageUser();
  const deploys = await getPossibleCauses(userCtx(user), incidentId);
  return (
    <InfoCard title="Possible causes" description="Deploys of affected services since 24 h before the start. Timing is not proof.">
      {!deploys.length && <None>No deploys in this window.</None>}
      <ul className="divide-y">
        {deploys.map((d) => (
          <li key={d.id} className="space-y-1 py-2">
            <p className="break-words">
              <span className="font-mono">{d.version}</span> deployed {formatDuration(Math.abs(d.msBeforeStart))} {d.msBeforeStart >= 0 ? "before" : "after"} start, by {d.author}
            </p>
            <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
              {d.service.name} · <RelativeTime iso={d.deployedAt.toISOString()} timeZone={user.timezone} />
              {d.shortlyBefore && <Badge variant="secondary">Shortly before start</Badge>}
            </p>
          </li>
        ))}
      </ul>
    </InfoCard>
  );
}

export async function BlastRadiusCard({ incidentId }: Props) {
  const { upstream, downstream } = await getBlastRadius(userCtx(await requirePageUser()), incidentId);
  const groups = [
    { label: "Used by (may be affected)", services: downstream },
    { label: "Depends on (may be the cause)", services: upstream },
  ].filter((g) => g.services.length);
  return (
    <InfoCard title="Blast radius">
      {!groups.length && <None>No dependencies are recorded.</None>}
      <div className="space-y-3">
        {groups.map((g) => (
          <section key={g.label}>
            <h3 className="text-muted-foreground text-xs font-medium">{g.label}</h3>
            <ul>
              {g.services.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 py-1">
                  <Link href={`/services/${s.key}`} className="underline-offset-4 hover:underline">{s.name}</Link>
                  <StatusBadge status={s.health} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </InfoCard>
  );
}

export async function LinkedAlertsCard({ incidentId }: Props) {
  const user = await requirePageUser();
  const { alerts } = await getIncidentOverview(userCtx(user), incidentId);
  return (
    <InfoCard title={`Linked alerts (${alerts.length})`}>
      {!alerts.length && <None>No alerts are linked.</None>}
      <ScrollArea className={alerts.length > 6 ? "h-80" : undefined}>
        <ul className="divide-y">
          {alerts.map((a) => (
            <li key={a.id} className="space-y-1 py-2">
              <Link href={`/alerts?alert=${a.id}`} className="break-words underline-offset-4 hover:underline">{a.title}</Link>
              <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                <SeverityBadge severity={a.severity} /> <StatusBadge status={a.status} />
                {a.count > 1 && <span>×{a.count}</span>}
                <span>{a.service.name}</span> <RelativeTime iso={a.lastSeenAt.toISOString()} timeZone={user.timezone} />
              </p>
            </li>
          ))}
        </ul>
      </ScrollArea>
    </InfoCard>
  );
}

export async function SimilarIncidentsCard({ incidentId }: Props) {
  const user = await requirePageUser();
  const similar = await getSimilarIncidents(userCtx(user), incidentId);
  return (
    <InfoCard title="Similar incidents">
      {!similar.length && <None>No similar past incidents.</None>}
      <ul className="divide-y">
        {similar.map((s) => (
          <li key={s.number} className="space-y-1 py-2">
            <div className="flex items-start gap-2">
              <SeverityBadge severity={s.severity} />
              <Link href={`/incidents/${s.number}`} className="break-words underline-offset-4 hover:underline">INC-{s.number} {s.title}</Link>
            </div>
            {s.resolutionSummary && <p className="line-clamp-3 break-words">{s.resolutionSummary}</p>}
            <p className="text-muted-foreground flex flex-wrap gap-2 text-xs">
              {s.resolvedAt && <span>Resolved <RelativeTime iso={s.resolvedAt.toISOString()} timeZone={user.timezone} /></span>}
              {s.sharedService && <span>Same service</span>}
              {s.hasPostmortem && <Link href={`/incidents/${s.number}/postmortem`} className="underline">Postmortem</Link>}
            </p>
          </li>
        ))}
      </ul>
    </InfoCard>
  );
}
