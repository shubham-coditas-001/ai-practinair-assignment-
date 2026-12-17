import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const SOLID: Record<string, string> = {
  SEV1: "bg-sev1", SEV2: "bg-sev2", SEV3: "bg-sev3", SEV4: "bg-sev4",
  critical: "bg-sev1", high: "bg-sev2", warning: "bg-sev3", info: "bg-sev4",
};
/** Filled badge for incident (SEV1-4) or alert (critical..info) severity. */
export function SeverityBadge({ severity, className }: { severity: string; className?: string }) {
  return <Badge className={cn("text-on-solid border-transparent capitalize", SOLID[severity] ?? "bg-neutral", className)}>{severity}</Badge>;
}

const DOT: Record<string, string> = {
  investigating: "bg-sev1", identified: "bg-sev2", monitoring: "bg-sev4", resolved: "bg-success",
  triggered: "bg-sev1", acked: "bg-sev4",
  operational: "bg-success", degraded: "bg-sev3", outage: "bg-sev1",
  todo: "bg-neutral", in_progress: "bg-sev4", done: "bg-success",
  draft: "bg-neutral", in_review: "bg-sev4", published: "bg-success",
};
const LABEL: Record<string, string> = { acked: "acknowledged", in_progress: "in progress", in_review: "in review", todo: "to do" };
/** Outline badge with a dot, for incident, alert, health, task and postmortem status. */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge variant="outline" className={cn("gap-1.5", className)}>
      <span className={cn("size-2 rounded-full", DOT[status] ?? "bg-neutral")} aria-hidden />
      <span className="first-letter:uppercase">{LABEL[status] ?? status}</span>
    </Badge>
  );
}
