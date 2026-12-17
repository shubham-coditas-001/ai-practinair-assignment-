import { DeletePolicy, PolicyForm } from "@/components/oncall/policy-form";
import { EmptyState, NotPermitted } from "@/components/shared/states";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { prisma } from "@/lib/db";
import { requirePageAdmin } from "@/server/auth/session";

export const metadata = { title: "Escalation policies" };

export default async function EscalationPage() {
  if (!(await requirePageAdmin())) return <NotPermitted />;
  const [policies, schedules, users] = await Promise.all([
    prisma.escalationPolicy.findMany({ orderBy: { name: "asc" }, include: { levels: { orderBy: { level: "asc" } }, services: { where: { archivedAt: null }, select: { name: true } } } }),
    prisma.schedule.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, active: true, role: true } }),
  ]);
  const people = users.filter((u) => u.active && u.role !== "VIEWER").map(({ id, name }) => ({ id, name }));
  const names = new Map([...schedules, ...users].map((x) => [x.id, x.name]));
  return (
    <>
      <PageHeader title="Escalation policies" description="Who is paged, in which order, and how long each person has to answer.">
        <PolicyForm schedules={schedules} people={people} />
      </PageHeader>
      {!policies.length && <EmptyState title="No policies yet">Every service needs one before it can page someone.</EmptyState>}
      <div className="grid gap-4 lg:grid-cols-2">
        {policies.map((p) => (
          <Card key={p.id}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                <h2>{p.name}</h2>
                <span className="flex gap-2">
                  <PolicyForm
                    schedules={schedules} people={people}
                    policy={{ id: p.id, name: p.name, levels: p.levels.map((l) => ({ targetType: l.targetType, targetId: l.userId ?? l.scheduleId ?? "", timeoutMin: String(l.timeoutMin) })) }}
                  />
                  {!p.services.length && <DeletePolicy id={p.id} name={p.name} />}
                </span>
              </CardTitle>
              <CardDescription>{p.services.length ? `Used by ${p.services.map((s) => s.name).join(", ")}` : "Not used by any service"}</CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="space-y-1 text-sm">
                {p.levels.map((l, i) => (
                  <li key={l.id}>
                    {i > 0 && <p className="text-muted-foreground pl-6">↓ if not acknowledged</p>}
                    <p className="flex flex-wrap justify-between gap-2 rounded-md border p-2">
                      <span><span className="text-muted-foreground mr-2">{l.level}</span><span className="font-medium">{names.get(l.userId ?? l.scheduleId ?? "") ?? "Missing target"}</span></span>
                      <span>wait {l.timeoutMin} min{i === p.levels.length - 1 && ", then repeat up to 3 times"}</span>
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
