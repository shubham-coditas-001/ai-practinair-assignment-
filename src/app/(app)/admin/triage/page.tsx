import { PageHeader } from "@/components/shared/page-header";
import { NotPermitted } from "@/components/shared/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TRIAGE_RULES } from "@/server/alerts/triage";
import { requirePageAdmin } from "@/server/auth/session";

export const metadata = { title: "Triage rules" };

export default async function TriagePage() {
  if (!(await requirePageAdmin())) return <NotPermitted />;
  return (
    <>
      <PageHeader title="Triage rules" description="Rules run from top to bottom and the first match decides. They cannot be edited yet." />
      <div className="rounded-lg border">
        <Table>
          <TableHeader><TableRow><TableHead className="w-12">#</TableHead><TableHead>When</TableHead><TableHead>Then</TableHead></TableRow></TableHeader>
          <TableBody>
            {TRIAGE_RULES.map((r) => (
              <TableRow key={r.position}>
                <TableCell className="tabular-nums">{r.position}</TableCell>
                <TableCell className="whitespace-normal">{r.condition}</TableCell>
                <TableCell className="whitespace-normal">{r.outcome}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-muted-foreground">
        Before rules 1 to 3 and 5, an alert that is not info joins an open incident on the same or a directly related service if that incident had
        activity in the last 15 minutes. It does not page again. If it looks worse than the incident, the Incident Commander is told.
      </p>
    </>
  );
}
