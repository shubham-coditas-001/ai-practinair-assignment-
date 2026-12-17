import { notFound, redirect } from "next/navigation";
import { AiSummaryCard } from "@/components/ai/summary-card";
import { LatestUpdateCard } from "@/components/comms/latest-update-card";
import { UpdatesTab } from "@/components/comms/updates-tab";
import { IncidentMetricsRow } from "@/components/metrics/incident-metrics";
import { PostmortemTab } from "@/components/postmortem/postmortem-tab";
import { AffectedServicesCard, BlastRadiusCard, LinkedAlertsCard, PossibleCausesCard, SimilarIncidentsCard } from "@/components/situation/context-cards";
import { Section } from "@/components/situation/section";
import { OpenTasksCard } from "@/components/tasks/open-tasks-card";
import { TasksTab } from "@/components/tasks/tasks-tab";
import { RecentTimelineCard } from "@/components/timeline/recent-timeline-card";
import { TimelineTab } from "@/components/timeline/timeline-tab";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { userCtx } from "@/lib/ctx";
import { requirePageUser } from "@/server/auth/session";
import { getIncidentByNumber } from "@/server/situation/service";

const TABS = {
  timeline: { name: "Timeline", Tab: TimelineTab },
  tasks: { name: "Tasks", Tab: TasksTab },
  updates: { name: "Updates", Tab: UpdatesTab },
  postmortem: { name: "Postmortem", Tab: PostmortemTab },
};

export default async function IncidentPage({ params, searchParams }: { params: Promise<{ number: string; tab?: string[] }>; searchParams: Promise<{ tab?: string | string[] }> }) {
  const [{ number, tab }, query] = await Promise.all([params, searchParams]);
  const incident = await getIncidentByNumber(userCtx(await requirePageUser()), Number(number));
  if (!incident) notFound();
  const incidentId = incident.id;

  // Some links name the tab as ?tab=postmortem.
  if (!tab && typeof query.tab === "string" && Object.hasOwn(TABS, query.tab)) redirect(`/incidents/${incident.number}/${query.tab}`);

  if (tab) {
    const key = tab[0] as keyof typeof TABS;
    if (tab.length > 1 || !Object.hasOwn(TABS, key) || (key === "postmortem" && !incident.postmortem)) notFound();
    const { name, Tab } = TABS[key];
    return <Section name={name}><Tab incidentId={incidentId} /></Section>;
  }

  // On small screens both columns collapse into one list, and `order` puts services and causes right after the impact.
  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-3 lg:items-start">
      <div className="contents lg:col-span-2 lg:flex lg:flex-col lg:gap-4">
        <Section name="Metrics" className="order-first empty:hidden"><IncidentMetricsRow incidentId={incidentId} /></Section>
        <Card>
          <CardHeader><CardTitle>Customer impact</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <p className="break-words whitespace-pre-line">{incident.customerImpact || <span className="text-muted-foreground">Not described yet.</span>}</p>
            {incident.description && <p className="text-muted-foreground break-words whitespace-pre-line">{incident.description}</p>}
          </CardContent>
        </Card>
        <Section name="AI summary" className="order-2 empty:hidden lg:order-none"><AiSummaryCard incidentId={incidentId} /></Section>
        <Section name="Latest update" className="order-2 lg:order-none"><LatestUpdateCard incidentId={incidentId} /></Section>
        <Section name="Open tasks" className="order-2 lg:order-none"><OpenTasksCard incidentId={incidentId} /></Section>
        <Section name="Recent timeline" className="order-2 lg:order-none"><RecentTimelineCard incidentId={incidentId} /></Section>
      </div>
      <div className="contents lg:flex lg:flex-col lg:gap-4">
        <Section name="Affected services" className="order-1 lg:order-none"><AffectedServicesCard incidentId={incidentId} /></Section>
        <Section name="Possible causes" className="order-1 lg:order-none"><PossibleCausesCard incidentId={incidentId} /></Section>
        <Section name="Blast radius" className="order-3 lg:order-none"><BlastRadiusCard incidentId={incidentId} /></Section>
        <Section name="Linked alerts" className="order-3 lg:order-none"><LinkedAlertsCard incidentId={incidentId} /></Section>
        <Section name="Similar incidents" className="order-3 lg:order-none"><SimilarIncidentsCard incidentId={incidentId} /></Section>
      </div>
    </div>
  );
}
