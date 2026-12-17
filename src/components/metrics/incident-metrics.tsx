import { userCtx } from "@/lib/ctx";
import { formatDuration } from "@/lib/time";
import { requirePageUser } from "@/server/auth/session";
import { getIncidentMetrics } from "@/server/metrics/service";
import { Definition } from "./parts";

const ITEMS = [
  ["ttd", "Time to detect", "From the start of the failure to when we detected it."],
  ["tta", "Time to acknowledge", "From the first page sent to its first acknowledgement."],
  ["ttm", "Time to mitigate", "From declaring the incident to stopping the customer impact."],
  ["ttr", "Time to resolve", "From declaring the incident to resolving it."],
] as const;

/** Async Server Component owned by MOD-12. Loads its own data. */
export async function IncidentMetricsRow({ incidentId }: { incidentId: string }) {
  const m = await getIncidentMetrics(userCtx(await requirePageUser()), incidentId);
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {ITEMS.map(([key, label, definition]) => {
        const ms = m[key];
        return (
          <div key={key}>
            <dt className="text-muted-foreground flex items-center text-xs">{label}<Definition name={label}>{definition}</Definition></dt>
            <dd className="font-medium tabular-nums">{ms === null ? "–" : formatDuration(ms)}</dd>
          </div>
        );
      })}
    </dl>
  );
}
