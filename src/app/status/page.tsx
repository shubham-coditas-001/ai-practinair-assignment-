import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { StatusBadge } from "@/components/shared/badges";
import { Markdown } from "@/components/shared/markdown";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { systemCtx } from "@/lib/ctx";
import { formatDateTime } from "@/lib/time";
import { getPublicStatus, type PublicIncident } from "@/server/comms/service";

export const metadata: Metadata = { title: "System status", description: "Current service health and incident updates." };
// Rendered on request, so the build needs no database. The data itself is shared for 30 s.
export const dynamic = "force-dynamic";
const cachedStatus = unstable_cache(() => getPublicStatus(systemCtx()), ["public-status"], { revalidate: 30 });

const when = (iso: string) => `${formatDateTime(new Date(iso), "UTC")} UTC`;

function IncidentCard({ incident }: { incident: PublicIncident }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          <h3>{incident.title}</h3>
          <StatusBadge status={incident.status} />
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-4">
          {incident.updates.map((u) => (
            <li key={u.id} className="space-y-1 border-l-2 pl-4">
              <p className="text-muted-foreground text-sm">
                <span className="capitalize">{u.status}</span> · <time dateTime={u.publishedAt}>{when(u.publishedAt)}</time>
              </p>
              <Markdown>{u.body}</Markdown>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

/** Public, and works without JavaScript. */
export default async function StatusPage() {
  const s = await cachedStatus();
  return (
    <main className="mx-auto max-w-3xl space-y-8 p-4 py-10">
      <h1 className="text-2xl font-semibold">System status</h1>
      <Alert>
        {s.allOperational ? <CircleCheck aria-hidden /> : <TriangleAlert aria-hidden />}
        <AlertTitle>{s.allOperational ? "All systems operational" : "Some systems are affected"}</AlertTitle>
        <AlertDescription>As of {when(s.generatedAt)}</AlertDescription>
      </Alert>

      {s.active.length > 0 && (
        <section aria-labelledby="active" className="space-y-3">
          <h2 id="active" className="text-lg font-semibold">Active incidents</h2>
          {s.active.map((i) => <IncidentCard key={i.key} incident={i} />)}
        </section>
      )}

      <section aria-labelledby="services" className="space-y-3">
        <h2 id="services" className="text-lg font-semibold">Services</h2>
        {s.services.length === 0 ? (
          <p className="text-muted-foreground">No services are listed yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {s.services.map((x) => (
              <li key={x.name} className="flex items-center justify-between gap-3 p-3">
                {x.name} <StatusBadge status={x.health} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="recent" className="space-y-3">
        <h2 id="recent" className="text-lg font-semibold">Last 14 days</h2>
        {s.recent.length === 0 ? (
          <p className="text-muted-foreground">No resolved incidents in the last 14 days.</p>
        ) : (
          s.recent.map((i) => <IncidentCard key={i.key} incident={i} />)
        )}
      </section>
    </main>
  );
}
