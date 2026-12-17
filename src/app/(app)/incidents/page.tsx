import type { Metadata } from "next";
import Link from "next/link";
import { IncidentFilters } from "@/components/incidents/incident-filters";
import { SeverityBadge, StatusBadge } from "@/components/shared/badges";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { DurationTimer, RelativeTime } from "@/components/shared/time";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { userCtx } from "@/lib/ctx";
import { requirePageUser } from "@/server/auth/session";
import { listFilters, listIncidents } from "@/server/incidents/queries";

export const metadata: Metadata = { title: "Incidents" };

type Search = Promise<Record<string, string | string[] | undefined>>;
const COLUMNS = ["Number", "Severity", "Title", "Status", "Services", "IC", "Started", "Duration"];

export default async function IncidentsPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const raw = Object.entries(await searchParams).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== "");
  // A hand-edited URL loses only its bad values.
  const bad = new Set(listFilters.safeParse(Object.fromEntries(raw)).error?.issues.map((i) => String(i.path[0])));
  const filters = Object.fromEntries(raw.filter(([k]) => k in listFilters.shape && !bad.has(k)));
  const [{ items, total, page, pages }, services] = await Promise.all([
    listIncidents(ctx, filters),
    ctx.db.service.findMany({ select: { key: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const filtered = Object.keys(filters).some((k) => k !== "page");
  const pageLink = (p: number) => `/incidents?${new URLSearchParams({ ...filters, page: String(p) })}`;

  return (
    <>
      <PageHeader title="Incidents" description={`${total} ${total === 1 ? "incident" : "incidents"}`} />
      <IncidentFilters services={services} />
      {total === 0 && filtered && (
        <EmptyState title="No incidents match these filters.">
          <Button variant="outline" size="sm" asChild><Link href="/incidents">Clear filters</Link></Button>
        </EmptyState>
      )}
      {total === 0 && !filtered && <EmptyState title="No incidents yet. That's good news." />}
      {items.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>{COLUMNS.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow>
          </TableHeader>
          <TableBody>
            {items.map((i) => (
              <TableRow key={i.id}>
                <TableCell className="font-mono"><Link className="hover:underline" href={`/incidents/${i.number}`}>INC-{i.number}</Link></TableCell>
                <TableCell><SeverityBadge severity={i.severity} /></TableCell>
                <TableCell className="max-w-80 truncate font-medium">
                  <Link className="hover:underline" href={`/incidents/${i.number}`}>{i.title}</Link>
                </TableCell>
                <TableCell><StatusBadge status={i.status} /></TableCell>
                <TableCell className="max-w-60 truncate">{i.services.map((s) => s.service.name).join(", ")}</TableCell>
                <TableCell>{i.roles.find((r) => r.role === "IC")?.user.name ?? <span className="text-muted-foreground">Unassigned</span>}</TableCell>
                <TableCell><RelativeTime iso={i.startedAt.toISOString()} timeZone={user.timezone} /></TableCell>
                <TableCell><DurationTimer from={i.declaredAt.toISOString()} to={i.resolvedAt?.toISOString()} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {(pages > 1 || page > pages) && (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm">
          {page > 1 ? <Button variant="outline" size="sm" asChild><Link href={pageLink(Math.min(page - 1, pages))}>Previous</Link></Button> : <span />}
          <span>Page {page} of {pages}</span>
          {page < pages ? <Button variant="outline" size="sm" asChild><Link href={pageLink(page + 1)}>Next</Link></Button> : <span />}
        </nav>
      )}
    </>
  );
}
