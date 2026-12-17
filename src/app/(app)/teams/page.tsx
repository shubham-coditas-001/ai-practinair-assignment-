import Link from "next/link";
import { TeamFormButton } from "@/components/catalog/team-form";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { userCtx } from "@/lib/ctx";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { listPeople, listTeams } from "@/server/catalog/service";

export const metadata = { title: "Teams" };
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export default async function TeamsPage() {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const admin = can(user, "admin");
  const [teams, people] = await Promise.all([listTeams(ctx), admin ? listPeople(ctx) : []]);
  return (
    <>
      <PageHeader title="Teams" description="Each team owns services and shares an on-call rotation.">
        {admin && <TeamFormButton people={people} />}
      </PageHeader>
      {teams.length === 0 && <EmptyState title="No teams yet.">{admin && <p>Add a team, then give it services.</p>}</EmptyState>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {teams.map((t) => (
          <Card key={t.id}>
            <CardHeader><CardTitle><h2><Link href={`/teams/${t.id}`} className="underline-offset-4 hover:underline">{t.name}</Link></h2></CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <ul className="flex flex-wrap gap-2" aria-label={`Members of ${t.name}`}>
                {t.members.map(({ user: m }) => <li key={m.id} className="flex items-center gap-1.5 text-sm"><UserAvatar name={m.name} />{m.name}</li>)}
              </ul>
              <p className="text-muted-foreground text-sm">{count(t.members.length, "member")}, {count(t._count.services, "service")}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
