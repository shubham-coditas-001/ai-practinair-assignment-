import { Server, Users } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { ServiceFilters } from "@/components/catalog/service-filters";
import { ServiceFormButton } from "@/components/catalog/service-form";
import { StatusBadge } from "@/components/shared/badges";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { userCtx } from "@/lib/ctx";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";
import { HEALTHS, TIERS } from "@/server/catalog/schemas";
import { getServiceFormOptions, listServices } from "@/server/catalog/service";

export const metadata = { title: "Services" };

// Unknown values in the URL are ignored.
const query = z.object({
  team: z.uuid().optional().catch(undefined),
  tier: z.enum(TIERS).optional().catch(undefined),
  health: z.enum(HEALTHS).optional().catch(undefined),
  show: z.literal("archived").optional().catch(undefined),
});

export default async function ServicesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePageUser();
  const ctx = userCtx(user);
  const f = query.parse(await searchParams);
  const [services, options] = await Promise.all([
    listServices(ctx, { teamId: f.team, tier: f.tier, health: f.health, archived: f.show === "archived" }),
    getServiceFormOptions(ctx),
  ]);
  const filtered = Object.values(f).some(Boolean);

  return (
    <>
      <PageHeader title="Services" description="Who owns each service, how it is doing and who is on call.">
        {can(user, "admin") && <ServiceFormButton options={options} />}
      </PageHeader>
      <ServiceFilters teams={options.teams} value={f} />
      {services.length === 0 ? (
        <EmptyState icon={<Server aria-hidden />} title={filtered ? "No services match these filters." : "Add your first service so alerts can reach the right team."}>
          {filtered && <Button variant="outline" asChild><Link href="/services">Clear filters</Link></Button>}
        </EmptyState>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Service</TableHead><TableHead>Health</TableHead><TableHead className="hidden md:table-cell">Team</TableHead>
              <TableHead className="hidden sm:table-cell">Tier</TableHead><TableHead className="hidden lg:table-cell">Audience</TableHead><TableHead className="hidden md:table-cell">On call now</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {services.map((s) => (
              <TableRow key={s.id}>
                <TableCell>
                  <Link href={`/services/${s.key}`} className="font-medium underline-offset-4 hover:underline">{s.name}</Link>
                  <div className="text-muted-foreground font-mono text-xs">{s.key}</div>
                </TableCell>
                <TableCell><StatusBadge status={s.health} /></TableCell>
                <TableCell className="hidden md:table-cell"><Link href={`/teams/${s.team.id}`} className="underline-offset-4 hover:underline">{s.team.name}</Link></TableCell>
                <TableCell className="hidden sm:table-cell"><Badge variant="outline" className="capitalize">{s.tier}</Badge></TableCell>
                <TableCell className="hidden lg:table-cell">
                  {s.customerFacing ? <span className="flex items-center gap-1.5"><Users className="size-4" aria-hidden /> Customer-facing</span> : <span className="text-muted-foreground">Internal</span>}
                </TableCell>
                <TableCell className="hidden md:table-cell">{s.onCall?.user.name ?? <span className="text-muted-foreground">Nobody</span>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
