import Link from "next/link";
import { z } from "zod";
import { SeverityBadge, StatusBadge } from "@/components/shared/badges";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { userCtx } from "@/lib/ctx";
import { formatDateTime } from "@/lib/time";
import { requirePageUser } from "@/server/auth/session";
import { listPostmortems, POSTMORTEM_FILTERS, tabLink, type PostmortemFilter } from "@/server/postmortem/service";

export const metadata = { title: "Postmortems" };

const PAGE_SIZE = 50;
const LABEL: Record<PostmortemFilter, string> = { open: "Not published", draft: "Draft", in_review: "In review", published: "Published", all: "All" };
const params = z.object({
  status: z.enum(POSTMORTEM_FILTERS).catch("open"),
  mine: z.literal("1").optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

export default async function PostmortemsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePageUser();
  const { status, mine, page } = params.parse(await searchParams);
  const { rows, total } = await listPostmortems(userCtx(user), { filter: status, mine: !!mine, page, pageSize: PAGE_SIZE });
  const href = (o: { status?: string; mine?: string; page?: number }) =>
    `/postmortems?${new URLSearchParams({ status: o.status ?? status, ...((o.mine ?? mine) ? { mine: "1" } : {}), ...(o.page ? { page: String(o.page) } : {}) })}`;

  return (
    <div className="space-y-4">
      <PageHeader title="Postmortems" description="What each major incident taught us." />
      <nav aria-label="Filter postmortems" className="flex flex-wrap gap-2">
        {POSTMORTEM_FILTERS.map((f) => (
          <Button key={f} asChild size="sm" variant={f === status ? "secondary" : "ghost"}>
            <Link href={href({ status: f })} aria-current={f === status ? "page" : undefined}>{LABEL[f]}</Link>
          </Button>
        ))}
        <Button asChild size="sm" variant={mine ? "secondary" : "ghost"}>
          <Link href={href({ mine: mine ? "" : "1" })} aria-current={mine ? "true" : undefined}>Mine only</Link>
        </Button>
      </nav>
      {rows.length === 0 ? (
        <EmptyState title="No postmortems here">They are created when a SEV1 or SEV2 incident is resolved.</EmptyState>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Incident</TableHead><TableHead>Severity</TableHead><TableHead>Status</TableHead>
              <TableHead>Owner</TableHead><TableHead>Due</TableHead><TableHead className="text-right">Open actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="max-w-96 truncate"><Link href={tabLink(r.incident.number)} className="font-medium hover:underline">INC-{r.incident.number} {r.incident.title}</Link></TableCell>
                <TableCell><SeverityBadge severity={r.incident.severity} /></TableCell>
                <TableCell><StatusBadge status={r.status} /></TableCell>
                <TableCell>{r.owner.name}</TableCell>
                <TableCell className={r.overdue ? "text-destructive font-medium" : undefined}>{formatDateTime(r.dueAt, user.timezone)}{r.overdue && " (overdue)"}</TableCell>
                <TableCell className="text-right tabular-nums">{r.openActions}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{total} postmortems</span>
          <div className="flex gap-2">
            {page > 1 && <Button asChild size="sm" variant="outline"><Link href={href({ page: page - 1 })}>Previous</Link></Button>}
            {page * PAGE_SIZE < total && <Button asChild size="sm" variant="outline"><Link href={href({ page: page + 1 })}>Next</Link></Button>}
          </div>
        </div>
      )}
    </div>
  );
}
