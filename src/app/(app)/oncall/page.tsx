import Link from "next/link";
import { EmptyState } from "@/components/shared/states";
import { PageHeader } from "@/components/shared/page-header";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { userCtx } from "@/lib/ctx";
import { formatDateTime } from "@/lib/time";
import { requirePageUser } from "@/server/auth/session";
import { getOnCall } from "@/server/oncall/service";

export const metadata = { title: "On-call" };

export default async function OnCallPage() {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const teams = await ctx.db.team.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  const now = ctx.now();
  const rows = await Promise.all(
    teams.map(async (team) => {
      const current = await getOnCall(ctx, team.id, now);
      return { team, current, next: current && (await getOnCall(ctx, team.id, current.until)) };
    }),
  );
  rows.sort((a, b) => Number(b.current?.user.id === user.id) - Number(a.current?.user.id === user.id));
  return (
    <>
      <PageHeader title="On-call" description="Who responds right now, per team." />
      {!rows.length && <EmptyState title="No teams yet">Teams appear here once an Admin creates them.</EmptyState>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map(({ team, current, next }) => (
          <Card key={team.id}>
            <CardHeader><CardTitle className="flex items-center justify-between gap-2"><h2>{team.name}</h2>{current?.user.id === user.id && <Badge>You</Badge>}</CardTitle></CardHeader>
            <CardContent className="flex-1 space-y-2 text-sm">
              {current ? (
                <>
                  <div className="flex items-center gap-2 text-base font-medium"><UserAvatar name={current.user.name} />{current.user.name}</div>
                  <p>until {formatDateTime(current.until, user.timezone)}</p>
                  {current.user.phone && <p><a className="underline" href={`tel:${current.user.phone.replace(/[^+\d]/g, "")}`}>{current.user.phone}</a></p>}
                  <p className="text-muted-foreground">Next: {next ? next.user.name : "nobody"}</p>
                </>
              ) : (
                <p className="text-destructive font-medium">Nobody is on call. Pages go straight to the next level.</p>
              )}
            </CardContent>
            <CardFooter><Button asChild variant="outline" size="sm"><Link href={`/oncall/${team.id}`}>View schedule</Link></Button></CardFooter>
          </Card>
        ))}
      </div>
    </>
  );
}
