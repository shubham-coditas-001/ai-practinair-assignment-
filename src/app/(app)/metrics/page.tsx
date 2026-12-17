import Link from "next/link";
import { z } from "zod";
import { IncidentsChart, MttrChart, NoisyChart, type WeekPoint } from "@/components/metrics/charts";
import { MetricsFilters } from "@/components/metrics/filters";
import { ChartCard, StatCard } from "@/components/metrics/parts";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { userCtx } from "@/lib/ctx";
import { formatDuration } from "@/lib/time";
import { requirePageUser } from "@/server/auth/session";
import { percent, type Ratio, type Stat } from "@/server/metrics/formulas";
import { lastDays } from "@/server/metrics/period";
import { getDashboard, getFilterOptions, type GroupRow, type MetricStat } from "@/server/metrics/service";

export const metadata = { title: "Metrics" };

const GOAL_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
const filters = z.object({
  days: z.enum(["7", "30", "90", "365"]).catch("30"),
  severity: z.enum(["SEV1", "SEV2", "SEV3", "SEV4"]).optional().catch(undefined),
  service: z.uuid().optional().catch(undefined),
  team: z.uuid().optional().catch(undefined),
});

const time = (ms: number | null) => (ms === null ? "–" : formatDuration(ms));
const ratioText = (r: Ratio) => (r.total ? `${percent(r)}%` : "–");

export default async function MetricsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const f = filters.parse(await searchParams);
  const period = lastDays(ctx.now(), Number(f.days), user.timezone);
  const [d, options] = await Promise.all([
    getDashboard(ctx, { ...period, severity: f.severity, serviceId: f.service, teamId: f.team, timeZone: user.timezone }),
    getFilterOptions(ctx),
  ]);

  const day = (t: number) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: user.timezone }).format(t);
  const [first, last] = [period.from.getTime(), period.to.getTime() - 1];
  const weeks: WeekPoint[] = d.weeks.map((w) => {
    const start = Math.max(Date.parse(w.start), first);
    // Half a day short of the next Monday, so a clock change cannot move the label.
    const end = Math.min(Date.parse(w.start) + 6.5 * DAY_MS, last);
    return { week: day(start), range: `${day(start)} – ${day(end)}`, mttr: w.mttr.mean, sample: w.mttr.sample, SEV1: w.SEV1, SEV2: w.SEV2, SEV3: w.SEV3, SEV4: w.SEV4 };
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Metrics" description={`${day(first)} – ${day(last)}, compared with the ${f.days} days before`} />
      <MetricsFilters values={f} services={options.services} teams={options.teams} />

      {d.incidents.total === 0 ? (
        <EmptyState title="No incidents in this period.">Try a longer range.</EmptyState>
      ) : (
        <>
          <section aria-label="Response times" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <TimeCard title="MTTR" stat={d.mttr} definition="Mean time from declaring an incident to resolving it. Unresolved incidents are left out." />
            <TimeCard title="MTTA" stat={d.mtta} goal definition="Mean time from the first page sent to its first acknowledgement." />
            <TimeCard title="MTTD" stat={d.mttd} goal definition="Mean time from the start of the failure to detection. Only as good as the start times people record.">
              <p>{d.correctedStarts} with a corrected start time</p>
            </TimeCard>
            <TimeCard title="MTTM" stat={d.mttm} definition="Mean time from declaring an incident to stopping its customer impact." />
            <StatCard title="Incidents" value={String(d.incidents.total)} definition="Incidents declared in the period, without deleted and merged ones.">
              <p>{d.incidents.bySeverity.SEV1} SEV1, {d.incidents.unresolved} unresolved</p>
              <p>{d.incidents.previous} in the period before</p>
              <p>{ratioText(d.autoDetected)} detected automatically</p>
            </StatCard>
          </section>
          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard title="MTTR by week" table={<DataTable head={["Week", "MTTR", "Resolved incidents"]} rows={weeks.map((w) => [w.range, time(w.mttr), w.sample])} />}>
              <MttrChart data={weeks} />
            </ChartCard>
            <ChartCard title="Incidents per week" table={<DataTable head={["Week", "SEV1", "SEV2", "SEV3", "SEV4"]} rows={weeks.map((w) => [w.range, w.SEV1, w.SEV2, w.SEV3, w.SEV4])} />}>
              <IncidentsChart data={weeks} />
            </ChartCard>
          </div>
        </>
      )}

      {d.noisiest.length > 0 && (
        <ChartCard title="Noisiest services" table={<DataTable head={["Service", "Alerts", "Never acted on"]} rows={d.noisiest.map((s) => [s.name, s.alerts, s.ignored])} />}>
          {f.severity && <p className="text-muted-foreground text-sm">Alerts have their own severity, so the severity filter does not apply to alert counts or noise.</p>}
          <NoisyChart data={d.noisiest} />
        </ChartCard>
      )}

      <section aria-label="Follow-through" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <RatioCard title="Alert noise" ratio={d.noise} unit="alerts ignored" definition="Alerts never acknowledged and never linked to an incident, of all alerts except info. Lower is better." />
        <RatioCard title="Postmortems on time" ratio={d.postmortems} unit="published on time" definition="SEV1 and SEV2 postmortems published by their due date, of those that fell due in the period." />
        <RatioCard title="Follow-ups on time" ratio={d.followUps} unit="done on time" definition="Follow-ups done by their due date, of those that fell due in the period." />
        <RatioCard title="Update cadence" ratio={d.cadence} unit="intervals with an update" definition="Intervals with a status update, of those expected for SEV1 (30 minutes) and SEV2 (60 minutes), using the current severity." />
        <RatioCard title="Repeat incidents" ratio={d.repeats} unit="seen before" definition="Incidents whose service and root cause category also appeared in the previous 90 days, of those with a category." />
      </section>

      {d.incidents.total > 0 && (
        <section aria-label="By service and team" className="space-y-6">
          <GroupTable title="By service" rows={d.byService} />
          <p className="text-muted-foreground text-sm">An incident that affects two services counts under each, so these rows can add up to more than the total.</p>
          <GroupTable title="By team" rows={d.byTeam} />
        </section>
      )}
    </div>
  );
}

function TimeCard({ title, stat, goal, definition, children }: { title: string; stat: MetricStat; goal?: boolean; definition: string; children?: React.ReactNode }) {
  const { trend } = stat;
  return (
    <StatCard title={title} value={time(stat.mean)} definition={definition}>
      <p>Median {time(stat.median)} ({stat.sample} of {stat.total} incidents)</p>
      {goal && stat.mean !== null && <p>{stat.mean < GOAL_MS ? "Meets" : "Misses"} the goal of under 5 minutes</p>}
      {trend === 0 && <p>No change</p>}
      {trend !== null && trend < 0 && <p className="text-success">↓ {-trend}% better</p>}
      {trend !== null && trend > 0 && <p className="text-destructive">↑ {trend}% worse</p>}
      {children}
    </StatCard>
  );
}

function RatioCard({ title, ratio, unit, definition }: { title: string; ratio: Ratio; unit: string; definition: string }) {
  return (
    <StatCard title={title} value={ratioText(ratio)} definition={definition}>
      <p>{ratio.total ? `${ratio.part} of ${ratio.total} ${unit}` : "Nothing to measure yet"}</p>
    </StatCard>
  );
}

function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <Table>
      <TableHeader><TableRow>{head.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{rows.map((r, n) => <TableRow key={n}>{r.map((c, i) => <TableCell key={i} className="tabular-nums">{c}</TableCell>)}</TableRow>)}</TableBody>
    </Table>
  );
}

const statText = (s: Stat) => (s.mean === null ? "–" : `${formatDuration(s.mean)} (${s.sample} of ${s.total})`);
function GroupTable({ title, rows }: { title: string; rows: GroupRow[] }) {
  if (!rows.length) return null;
  return (
    <div className="space-y-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <Table>
        <TableHeader>
          <TableRow><TableHead>Name</TableHead><TableHead>Incidents</TableHead><TableHead>MTTD</TableHead><TableHead>MTTA</TableHead><TableHead>MTTR</TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell>{r.key ? <Link href={`/incidents?service=${encodeURIComponent(r.key)}`} className="font-medium hover:underline">{r.name}</Link> : r.name}</TableCell>
              <TableCell className="tabular-nums">{r.incidents}</TableCell>
              {[r.mttd, r.mtta, r.mttr].map((s, n) => <TableCell key={n} className="tabular-nums">{statText(s)}</TableCell>)}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
