import { BookOpen, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArchiveServiceButton } from "@/components/catalog/confirm-button";
import { ServiceFormButton } from "@/components/catalog/service-form";
import { SeverityBadge, StatusBadge } from "@/components/shared/badges";
import { PageHeader } from "@/components/shared/page-header";
import { RelativeTime } from "@/components/shared/time";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { userCtx } from "@/lib/ctx";
import { NotFoundError } from "@/lib/errors";
import { formatDateTime } from "@/lib/time";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { getServiceDetail, getServiceFormOptions } from "@/server/catalog/service";

type Linked = { id: string; key: string; name: string; archivedAt: Date | null; health: string };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <Card><CardHeader><CardTitle><h2>{title}</h2></CardTitle></CardHeader><CardContent className="space-y-3 text-sm">{children}</CardContent></Card>;
}
const None = ({ children }: { children: React.ReactNode }) => <p className="text-muted-foreground">{children}</p>;

function ServiceList({ services, empty }: { services: Linked[]; empty: string }) {
  if (!services.length) return <None>{empty}</None>;
  return (
    <ul className="space-y-2">
      {services.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center justify-between gap-2">
          <Link href={`/services/${s.key}`} className="underline-offset-4 hover:underline">{s.name}{s.archivedAt && " (archived)"}</Link>
          <StatusBadge status={s.health} />
        </li>
      ))}
    </ul>
  );
}

export default async function ServicePage({ params }: { params: Promise<{ key: string }> }) {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const s = await getServiceDetail(ctx, (await params).key).catch((e: unknown) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const options = can(user, "admin") ? await getServiceFormOptions(ctx) : null;
  // Archived dependencies are not in the picker's list, but stay visible on this service.
  const archived = s.dependsOn.filter((d) => d.archivedAt).map((d) => ({ id: d.id, key: d.key, name: `${d.name} (archived)` }));
  const time = (d: Date) => <span className="text-muted-foreground text-xs"><RelativeTime iso={d.toISOString()} timeZone={user.timezone} /></span>;

  return (
    <>
      <PageHeader title={s.name}>
        {s.runbookUrl && <Button variant="outline" asChild><a href={s.runbookUrl} target="_blank" rel="noopener noreferrer"><BookOpen aria-hidden /> Open runbook</a></Button>}
        {options && (
          <>
            <ServiceFormButton
              options={{ ...options, services: [...options.services, ...archived] }}
              service={{
                id: s.id, key: s.key, name: s.name, description: s.description, teamId: s.teamId, tier: s.tier, customerFacing: s.customerFacing,
                runbookUrl: s.runbookUrl ?? "", healthUrl: s.healthUrl ?? "", escalationPolicyId: s.escalationPolicyId, dependsOnIds: s.dependsOn.map((d) => d.id),
              }}
            />
            <ArchiveServiceButton id={s.id} name={s.name} archived={s.archivedAt !== null} />
          </>
        )}
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground font-mono text-xs">{s.key}</span>
        <StatusBadge status={s.health} />
        <Badge variant="outline">Tier: {s.tier}</Badge>
        {s.customerFacing && <Badge variant="outline"><Users aria-hidden /> Customer-facing</Badge>}
        <span>Owned by <Link href={`/teams/${s.team.id}`} className="underline underline-offset-4">{s.team.name}</Link></span>
      </div>
      {s.archivedAt && <Alert><AlertTitle>This service is archived</AlertTitle><AlertDescription>New alerts for it are rejected. Its history is kept.</AlertDescription></Alert>}

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="dependencies">Dependencies</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="grid gap-4 md:grid-cols-2">
          <Section title="About">{s.description ? <p className="whitespace-pre-wrap">{s.description}</p> : <None>No description yet.</None>}</Section>
          <Section title="On call now">
            {s.onCall ? <p><span className="font-medium">{s.onCall.user.name}</span> until {formatDateTime(s.onCall.until, user.timezone)} ({user.timezone})</p> : <None>Nobody is on call for {s.team.name}.</None>}
          </Section>
          <Section title="Escalation policy">
            <p className="font-medium">{s.escalationPolicy.name}</p>
            <ol className="space-y-1">
              {s.levels.map((l) => <li key={l.level}>{l.level}. {l.target} <span className="text-muted-foreground">({l.timeoutMin} min to answer)</span></li>)}
            </ol>
            {!s.levels.length && <None>This policy has no levels, so nobody is paged.</None>}
          </Section>
        </TabsContent>
        <TabsContent value="dependencies" className="grid gap-4 md:grid-cols-2">
          <Section title="Depends on"><ServiceList services={s.dependsOn} empty="This service depends on nothing in the catalog." /></Section>
          <Section title="Used by"><ServiceList services={s.usedBy} empty="No other service depends on this one." /></Section>
        </TabsContent>
        <TabsContent value="activity" className="grid gap-4 lg:grid-cols-3">
          <Section title="Incidents">
            {!s.incidents.length && <None>No incidents.</None>}
            {s.incidents.map((i) => (
              <div key={i.id} className="space-y-1">
                <Link href={`/incidents/${i.number}`} className="underline-offset-4 hover:underline">INC-{i.number} {i.title}</Link>
                <div className="flex flex-wrap items-center gap-2"><SeverityBadge severity={i.severity} /><StatusBadge status={i.status} />{time(i.declaredAt)}</div>
              </div>
            ))}
          </Section>
          <Section title="Alerts">
            {!s.alerts.length && <None>No alerts.</None>}
            {s.alerts.map((a) => (
              <div key={a.id} className="space-y-1">
                <Link href={`/alerts?alert=${a.id}`} className="underline-offset-4 hover:underline">{a.title}{a.count > 1 && ` (${a.count} times)`}</Link>
                <div className="flex flex-wrap items-center gap-2"><SeverityBadge severity={a.severity} /><StatusBadge status={a.status} />{time(a.lastSeenAt)}</div>
              </div>
            ))}
          </Section>
          <Section title="Deploys">
            {!s.deploys.length && <None>No deploys.</None>}
            {s.deploys.map((d) => <p key={d.id}><span className="font-mono">{d.version}</span> by {d.author} {time(d.deployedAt)}</p>)}
          </Section>
        </TabsContent>
      </Tabs>
    </>
  );
}
