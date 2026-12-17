import { BellOff } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { AlertActions, AlertDetail } from "@/components/alerts/alert-detail";
import { AlertFilters } from "@/components/alerts/alert-filters";
import { AlertSheet } from "@/components/alerts/alert-sheet";
import { SeverityBadge, StatusBadge } from "@/components/shared/badges";
import { PageHeader } from "@/components/shared/page-header";
import { ServiceChip } from "@/components/shared/service-chip";
import { EmptyState } from "@/components/shared/states";
import { RelativeTime } from "@/components/shared/time";
import { ReportIssueButton } from "@/components/alerts/report-issue-button";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { userCtx } from "@/lib/ctx";
import { NotFoundError } from "@/lib/errors";
import { alertFilterOptions, ALERTS_PER_PAGE, getAlert, listAlerts } from "@/server/alerts/service";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";

export const metadata = { title: "Alerts" };

/** Unusable values in the URL are ignored. */
const query = z.object({
  status: z.enum(["open", "all", "triggered", "acked", "resolved"]).optional().catch(undefined),
  severity: z.enum(["critical", "high", "warning", "info"]).optional().catch(undefined),
  service: z.string().optional().catch(undefined),
  source: z.string().optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
  alert: z.uuid().optional().catch(undefined),
});

export default async function AlertsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const { alert: selectedId, ...filters } = query.parse(await searchParams);
  const [{ rows, total }, options, selected] = await Promise.all([
    listAlerts(ctx, filters),
    alertFilterOptions(ctx),
    selectedId
      ? getAlert(ctx, selectedId).catch((e) => {
          if (e instanceof NotFoundError) return "missing" as const;
          throw e;
        })
      : null,
  ]);
  const canRespond = can(user, "respond");
  const page = filters.page ?? 1;
  const pages = Math.max(1, Math.ceil(total / ALERTS_PER_PAGE));
  const href = (extra: { alert?: string; page?: number }) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, ...extra })) if (v) q.set(k, String(v));
    return `/alerts${q.size ? `?${q}` : ""}`;
  };
  const filtered = !!(filters.severity || filters.service || filters.source || (filters.status && filters.status !== "open"));

  return (
    <>
      <PageHeader title="Alerts" description="Signals from your monitoring tools and reports from people.">
        {canRespond && <ReportIssueButton />}
      </PageHeader>
      <AlertFilters services={options.services.map((s) => ({ value: s.key, label: s.name }))} sources={options.sources} />

      {rows.length > 0 ? (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Severity</TableHead><TableHead>Alert</TableHead><TableHead>Service</TableHead><TableHead>Source</TableHead>
                <TableHead>Status</TableHead><TableHead>Last seen</TableHead><TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((a) => (
                <TableRow key={a.id}>
                  <TableCell><SeverityBadge severity={a.severity} /></TableCell>
                  <TableCell className="max-w-96 whitespace-normal">
                    <Link href={href({ alert: a.id })} scroll={false} className="font-medium break-words hover:underline">{a.title}</Link>
                    {a.count > 1 && <span className="text-muted-foreground ml-2 tabular-nums" aria-label={`seen ${a.count} times`}>×{a.count}</span>}
                  </TableCell>
                  <TableCell><ServiceChip name={a.service.name} serviceKey={a.service.key} /></TableCell>
                  <TableCell>{a.source}</TableCell>
                  <TableCell><StatusBadge status={a.status} /></TableCell>
                  <TableCell><RelativeTime iso={a.lastSeenAt.toISOString()} timeZone={user.timezone} /></TableCell>
                  <TableCell><AlertActions alert={a} canRespond={canRespond} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : filtered || page > 1 ? (
        <EmptyState title="No alerts match these filters."><Button asChild variant="outline" size="sm"><Link href="/alerts">Clear filters</Link></Button></EmptyState>
      ) : options.hasIntegrations ? (
        <EmptyState icon={<BellOff className="size-5" aria-hidden />} title="All quiet. No open alerts." />
      ) : (
        <EmptyState title="Connect a monitoring tool to receive alerts.">
          {can(user, "admin") && <Button asChild size="sm"><Link href="/admin/integrations">Add an integration</Link></Button>}
        </EmptyState>
      )}

      {pages > 1 && (
        <nav aria-label="Alert pages" className="flex items-center justify-between">
          <span className="text-muted-foreground">Page {page} of {pages} · {total} alerts</span>
          <div className="flex gap-2">
            {page > 1 && <Button asChild variant="outline" size="sm"><Link href={href({ page: page - 1 })}>Previous</Link></Button>}
            {page < pages && <Button asChild variant="outline" size="sm"><Link href={href({ page: page + 1 })}>Next</Link></Button>}
          </div>
        </nav>
      )}

      {selected === "missing" && <AlertSheet title="Alert not found" description="It may have been removed." closeHref={href({})}>Check the link and try again.</AlertSheet>}
      {selected && selected !== "missing" && (
        <AlertSheet title={selected.title} description={`Alert on ${selected.service.name}`} closeHref={href({})}>
          <AlertDetail alert={selected} timeZone={user.timezone} canRespond={canRespond} />
        </AlertSheet>
      )}
    </>
  );
}
