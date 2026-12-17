import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { FilterSelect } from "@/components/auth/filter-select";
import { UserRowMenu } from "@/components/auth/user-row-menu";
import { AddUserButton } from "@/components/auth/user-sheet";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, NotPermitted } from "@/components/shared/states";
import { RelativeTime } from "@/components/shared/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { userCtx } from "@/lib/ctx";
import { id } from "@/lib/schemas";
import { requirePageAdmin } from "@/server/auth/session";
import { listTeamOptions, listUsers } from "@/server/auth/users";

export const metadata: Metadata = { title: "Users" };

const ROLES = [{ value: "ADMIN", label: "Admin" }, { value: "RESPONDER", label: "Responder" }, { value: "VIEWER", label: "Viewer" }];
// An invalid filter in the URL is ignored.
const filters = z.object({
  q: z.string().max(100).optional().catch(undefined),
  role: z.enum(["ADMIN", "RESPONDER", "VIEWER"]).optional().catch(undefined),
  team: id.optional().catch(undefined),
  status: z.enum(["active", "inactive"]).optional().catch(undefined),
});

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requirePageAdmin();
  if (!actor) return <NotPermitted />;
  const ctx = userCtx(actor);
  const f = filters.parse(await searchParams);
  const [users, teams] = await Promise.all([
    listUsers(ctx, { q: f.q, role: f.role, teamId: f.team, active: f.status ? f.status === "active" : undefined }),
    listTeamOptions(ctx),
  ]);
  return (
    <>
      <PageHeader title="Users" description="Who can sign in, and what they may do."><AddUserButton teams={teams} /></PageHeader>
      <form className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="q">Search</Label>
          <Input id="q" key={f.q} name="q" type="search" placeholder="Name or email" defaultValue={f.q} className="w-56" />
        </div>
        <FilterSelect name="role" label="Role" value={f.role} all="All roles" options={ROLES} />
        <FilterSelect name="team" label="Team" value={f.team} all="All teams" options={teams.map((t) => ({ value: t.id, label: t.name }))} />
        <FilterSelect name="status" label="Status" value={f.status} all="All users" options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
        <Button type="submit" variant="secondary">Apply</Button>
      </form>
      {users.length === 0 ? (
        <EmptyState title="No users match these filters"><Button asChild variant="outline" size="sm"><Link href="/admin/users">Clear filters</Link></Button></EmptyState>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead>Teams</TableHead>
              <TableHead>Status</TableHead><TableHead>Last sign-in</TableHead><TableHead><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">{u.name}</TableCell>
                <TableCell>{u.email}</TableCell>
                <TableCell><Badge variant="secondary">{ROLES.find((r) => r.value === u.role)?.label}</Badge></TableCell>
                <TableCell className="whitespace-normal">{u.teams.map((t) => t.name).join(", ") || "–"}</TableCell>
                <TableCell>{u.active ? "Active" : <Badge variant="outline">Inactive</Badge>}</TableCell>
                <TableCell>{u.lastSignInAt ? <RelativeTime iso={u.lastSignInAt.toISOString()} timeZone={actor.timezone} /> : "Never"}</TableCell>
                <TableCell className="text-right"><UserRowMenu user={u} teams={teams} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
