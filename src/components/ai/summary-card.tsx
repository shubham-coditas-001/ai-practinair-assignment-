import { requirePageUser } from "@/server/auth/session";
import { aiEnabled } from "@/server/ai/service";
import { SummaryPanel } from "./summary-panel";

/** Async Server Component owned by MOD-13. Renders nothing while AI is off. */
export async function AiSummaryCard({ incidentId }: { incidentId: string }) {
  if (!aiEnabled()) return null;
  const { timezone } = await requirePageUser();
  return <SummaryPanel incidentId={incidentId} timeZone={timezone} />;
}
