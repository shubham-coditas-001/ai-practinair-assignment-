import type { Metadata } from "next";
import Link from "next/link";
import { SubscribeIncident } from "@/components/comms/subscribe-incident";
import { IncidentHeader } from "@/components/incidents/incident-header";
import { IncidentTabs } from "@/components/situation/incident-tabs";
import { LiveProvider } from "@/components/situation/live-provider";
import { Section } from "@/components/situation/section";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { userCtx } from "@/lib/ctx";
import { cn } from "@/lib/utils";
import { requirePageUser } from "@/server/auth/session";
import { getIncidentByNumber, getLastMajorChange } from "@/server/situation/service";

type Props = { params: Promise<{ number: string }> };

const BORDER = { SEV1: "border-sev1", SEV2: "border-sev2", SEV3: "border-sev3", SEV4: "border-sev4" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const incident = await getIncidentByNumber(userCtx(await requirePageUser()), Number((await params).number));
  return { title: incident ? `INC-${incident.number} ${incident.title}` : "Incident not found" };
}

export default async function IncidentLayout({ params, children }: Props & { children: React.ReactNode }) {
  const ctx = userCtx(await requirePageUser());
  const incident = await getIncidentByNumber(ctx, Number((await params).number));
  if (!incident) return children; // The page calls notFound, which shows not-found.tsx beside it.

  const change = await getLastMajorChange(ctx, incident.id);
  const text = { "incident.resolved": "Resolved", "incident.reopened": "Reopened" }[change?.type ?? ""] ?? `Severity is now ${incident.severity}`;
  return (
    <div className={cn("flex flex-col gap-4 border-t-4 pt-4", BORDER[incident.severity])}>
      <div className="flex items-center justify-end gap-3">
        <LiveProvider incidentId={incident.id} lastChange={change && { id: change.id, mine: change.mine, text: `${text}, by ${change.by}` }} />
        <Section name="Subscription"><SubscribeIncident incidentId={incident.id} /></Section>
      </div>
      {incident.mergedInto && (
        <Alert>
          <AlertTitle>Merged</AlertTitle>
          <AlertDescription>
            <p>This incident continues in <Link href={`/incidents/${incident.mergedInto.number}`} className="underline">INC-{incident.mergedInto.number} {incident.mergedInto.title}</Link>.</p>
          </AlertDescription>
        </Alert>
      )}
      <Section name="Incident header" className="contents"><IncidentHeader incidentId={incident.id} /></Section>
      <IncidentTabs number={incident.number} postmortem={!!incident.postmortem} />
      {children}
    </div>
  );
}
