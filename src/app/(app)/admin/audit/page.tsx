import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { AuditRowView } from "@/components/audit/audit-row";
import { FilterSelect } from "@/components/auth/filter-select";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, NotPermitted } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { userCtx } from "@/lib/ctx";
import { id } from "@/lib/schemas";
import { formatDateTime } from "@/lib/time";
import { listAuditActors, listAuditEntityTypes, listAuditLogs, words } from "@/server/audit/list";
import { requirePageAdmin } from "@/server/auth/session";

export const metadata: Metadata = { title: "Audit log" };

const day = z.iso.date().optional().catch(undefined);
// An invalid filter in the URL is ignored.
const filters = z.object({
  person: id.optional().catch(undefined),
  type: z.string().max(50).optional().catch(undefined).transform((v) => (v === "all" ? undefined : v || undefined)),
  entity: z.string().max(100).optional().catch(undefined).transform((v) => v || undefined),
  from: day,
  to: day,
  cursor: id.optional().catch(undefined),
});

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requirePageAdmin();
  if (!actor) return <NotPermitted />;
  const ctx = userCtx(actor);
  const f = filters.parse(await searchParams);
  const [{ rows, nextCursor }, people, types] = await Promise.all([
    listAuditLogs(ctx, { actorId: f.person, entityType: f.type, entityId: f.entity, from: f.from, to: f.to, cursor: f.cursor }),
    listAuditActors(ctx),
    listAuditEntityTypes(ctx),
  ]);
  const older = new URLSearchParams(Object.entries({ ...f, cursor: nextCursor ?? undefined }).filter((e): e is [string, string] => !!e[1]));
  const newest = new URLSearchParams([...older].filter(([k]) => k !== "cursor"));
  return (
    <>
      <PageHeader title="Audit log" description={`Who changed a setting, and when. Times are in ${actor.timezone}.`} />
      <form className="flex flex-wrap items-end gap-3">
        <FilterSelect name="person" label="Person" value={f.person} all="Everyone" options={people.map((p) => ({ value: p.id, label: p.name }))} />
        <FilterSelect name="type" label="Type" value={f.type} all="All types" options={types.map((t) => ({ value: t, label: words(t) }))} />
        <div className="grid gap-1.5">
          <Label htmlFor="from">From</Label>
          <Input id="from" key={f.from} name="from" type="date" defaultValue={f.from} className="w-40" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="to">To</Label>
          <Input id="to" key={f.to} name="to" type="date" defaultValue={f.to} className="w-40" />
        </div>
        <Button type="submit" variant="secondary">Apply</Button>
        {newest.size > 0 && <Button asChild variant="ghost"><Link href="/admin/audit">Clear filters</Link></Button>}
      </form>
      {f.entity && <p className="text-muted-foreground text-sm">Showing the history of {rows[0]?.entityName ?? "one item"} only.</p>}
      {rows.length === 0 ? (
        <EmptyState title="No changes match these filters." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow><TableHead>Time</TableHead><TableHead>Person</TableHead><TableHead>Change</TableHead><TableHead><span className="sr-only">Details</span></TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <AuditRowView key={r.id} changes={r.changes} label={`${r.summary} ${r.entityName}`}>
                <TableCell className="tabular-nums"><time dateTime={r.at.toISOString()}>{formatDateTime(r.at, actor.timezone)}</time></TableCell>
                <TableCell>{r.actor}</TableCell>
                <TableCell className="whitespace-normal">
                  {r.summary} {r.href ? <Link href={r.href} className="font-medium underline underline-offset-4">{r.entityName}</Link> : <span className="font-medium">{r.entityName}</span>}
                </TableCell>
              </AuditRowView>
            ))}
          </TableBody>
        </Table>
      )}
      <nav aria-label="Pages" className="flex justify-between">
        {f.cursor ? <Button asChild variant="outline"><Link href={`/admin/audit?${newest}`}>Newest</Link></Button> : <span />}
        {nextCursor && <Button asChild variant="outline"><Link href={`/admin/audit?${older}`}>Older</Link></Button>}
      </nav>
    </>
  );
}
