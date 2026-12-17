import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { AlertTriangle } from "lucide-react";
import { notFound } from "next/navigation";
import { OverrideForm, RemoveOverride, RotationForm } from "@/components/oncall/schedule-forms";
import { EmptyState } from "@/components/shared/states";
import { PageHeader } from "@/components/shared/page-header";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { userCtx } from "@/lib/ctx";
import { id } from "@/lib/schemas";
import { formatDateTime } from "@/lib/time";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { coverage } from "@/server/oncall/rotation";
import { scheduleInclude } from "@/server/oncall/service";

const FOUR_WEEKS = 28 * 86_400_000;

export default async function TeamSchedulePage({ params }: { params: Promise<{ team: string }> }) {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const teamId = id.safeParse((await params).team);
  if (!teamId.success) notFound();
  const team = await ctx.db.team.findUnique({ where: { id: teamId.data }, include: { schedules: { include: scheduleInclude, orderBy: { createdAt: "asc" } } } });
  if (!team) notFound();
  const admin = can(user, "admin");
  const people = admin ? await ctx.db.user.findMany({ where: { active: true, role: { not: "VIEWER" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const now = ctx.now();
  const local = (d: Date, tz: string) => format(new TZDate(d, tz), "yyyy-MM-dd'T'HH:mm");
  return (
    <>
      <PageHeader title={`${team.name} on-call`} description="The next four weeks.">
        {admin && <RotationForm teamId={team.id} people={people} initial={{ name: `${team.name} on-call`, timezone: user.timezone, startAt: `${format(now, "yyyy-MM-dd")}T09:00`, userIds: [] }} />}
      </PageHeader>
      {!team.schedules.length && <EmptyState title="No rotation yet">{admin ? "Add a rotation so pages reach someone." : "Ask an Admin to add one."}</EmptyState>}
      {team.schedules.map((s) => {
        const segments = coverage(s, now, new Date(now.getTime() + FOUR_WEEKS));
        const layer = s.layers.at(-1);
        const upcoming = s.overrides.filter((o) => o.endsAt > now);
        return (
          <Card key={s.id}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                <h2>{s.name} <span className="text-muted-foreground text-sm font-normal">{s.timezone}</span></h2>
                {admin && (
                  <span className="flex gap-2">
                    <RotationForm
                      teamId={team.id} scheduleId={s.id} people={people}
                      initial={{ name: s.name, timezone: s.timezone, startAt: local(layer?.startAt ?? now, s.timezone), userIds: layer?.users.map((u) => u.userId) ?? [] }}
                    />
                    <OverrideForm scheduleId={s.id} timezone={s.timezone} people={people} />
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {segments.filter((g) => !g.user).map((g) => (
                <Alert key={g.start.toISOString()} variant="destructive">
                  <AlertTriangle />
                  <AlertTitle className="line-clamp-none">Nobody is on call from {formatDateTime(g.start, s.timezone)} to {formatDateTime(g.end, s.timezone)}.</AlertTitle>
                </Alert>
              ))}
              <ol className="divide-y">
                {segments.map((g) => (
                  <li key={g.start.toISOString()} className={`flex flex-wrap items-center gap-3 py-2 text-sm ${g.override ? "border-l-4 border-dashed pl-3" : ""}`}>
                    <span className="flex min-w-40 items-center gap-2 font-medium">{g.user ? <><UserAvatar name={g.user.name} />{g.user.name}</> : "Nobody"}</span>
                    <span className="text-muted-foreground">{formatDateTime(g.start, s.timezone)} – {formatDateTime(g.end, s.timezone)}</span>
                    {g.override && <Badge variant="outline">Override</Badge>}
                  </li>
                ))}
              </ol>
              {upcoming.length > 0 && (
                <section className="space-y-2">
                  <h3 className="font-medium">Overrides</h3>
                  {upcoming.map((o) => (
                    <div key={o.id} className="flex flex-wrap items-center gap-2 text-sm">
                      {o.user.name}, {formatDateTime(o.startsAt, s.timezone)} – {formatDateTime(o.endsAt, s.timezone)}
                      {admin && <RemoveOverride id={o.id} name={o.user.name} />}
                    </div>
                  ))}
                </section>
              )}
            </CardContent>
          </Card>
        );
      })}
    </>
  );
}
