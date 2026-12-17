import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DeleteTeamButton } from "@/components/catalog/confirm-button";
import { TeamFormButton } from "@/components/catalog/team-form";
import { StatusBadge } from "@/components/shared/badges";
import { PageHeader } from "@/components/shared/page-header";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { userCtx } from "@/lib/ctx";
import { NotFoundError } from "@/lib/errors";
import { formatDateTime } from "@/lib/time";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { getTeam, listPeople } from "@/server/catalog/service";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <Card><CardHeader><CardTitle><h2>{title}</h2></CardTitle></CardHeader><CardContent className="space-y-3 text-sm">{children}</CardContent></Card>;
}

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const team = await getTeam(ctx, id).catch((e: unknown) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const members = team.members.map((m) => m.user);
  const people = can(user, "admin") ? await listPeople(ctx) : null;
  return (
    <>
      <PageHeader title={team.name}>
        {people && (
          <>
            {/* Deactivated members stay in the list, so that saving does not hide them. */}
            <TeamFormButton team={{ id, name: team.name, memberIds: members.map((m) => m.id) }} people={[...people, ...members.filter((m) => !m.active)]} />
            <DeleteTeamButton id={id} name={team.name} />
          </>
        )}
      </PageHeader>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Section title="Members">
          {!members.length && <p className="text-muted-foreground">No members yet.</p>}
          <ul className="space-y-2">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-2">
                <UserAvatar name={m.name} />
                <span>{m.name}<span className="text-muted-foreground block text-xs">{m.email}</span></span>
                {!m.active && <Badge variant="outline">Deactivated</Badge>}
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Services">
          {!team.services.length && <p className="text-muted-foreground">This team owns no services.</p>}
          <ul className="space-y-2">
            {team.services.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/services/${s.key}`} className="underline-offset-4 hover:underline">{s.name}</Link><StatusBadge status={s.health} />
              </li>
            ))}
          </ul>
        </Section>
        <Section title="On call">
          {team.onCall ? <p><span className="font-medium">{team.onCall.user.name}</span> until {formatDateTime(team.onCall.until, user.timezone)} ({user.timezone})</p> : <p className="text-muted-foreground">Nobody is on call.</p>}
          {team.schedules.map((s) => <p key={s.id} className="text-muted-foreground">{s.name}, {s.timezone}</p>)}
          <Link href="/oncall" className="underline underline-offset-4">View the rotation</Link>
        </Section>
      </div>
    </>
  );
}
