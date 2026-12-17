import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { userCtx } from "@/lib/ctx";
import { requirePageUser } from "@/server/auth/session";
import { listUpdates } from "@/server/comms/service";
import { UpdateItem } from "./update-item";

/** Async Server Component owned by MOD-09. Loads its own data. */
export async function LatestUpdateCard({ incidentId }: { incidentId: string }) {
  const ctx = userCtx(await requirePageUser());
  const [latest] = await listUpdates(ctx, incidentId, 1);
  return (
    <Card>
      <CardHeader><CardTitle>Latest update</CardTitle></CardHeader>
      <CardContent>
        {latest ? <UpdateItem update={latest} timeZone={ctx.actor.timezone} /> : <p className="text-muted-foreground text-sm">No updates yet.</p>}
      </CardContent>
    </Card>
  );
}
