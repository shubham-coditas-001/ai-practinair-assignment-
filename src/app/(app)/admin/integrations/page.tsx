import { CreateIntegration, RevokeIntegration } from "@/components/alerts/integration-forms";
import { PageHeader } from "@/components/shared/page-header";
import { ServiceChip } from "@/components/shared/service-chip";
import { EmptyState, NotPermitted } from "@/components/shared/states";
import { RelativeTime } from "@/components/shared/time";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { userCtx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { listIntegrations } from "@/server/alerts/integrations";
import { requirePageAdmin } from "@/server/auth/session";

export const metadata = { title: "Integrations" };

const TYPE_LABEL: Record<string, string> = {
  generic: "Generic webhook", alertmanager: "Prometheus Alertmanager", grafana: "Grafana", datadog: "Datadog", sentry: "Sentry", simulator: "Simulator", uptime: "Uptime checker",
};

export default async function IntegrationsPage() {
  const user = await requirePageAdmin();
  if (!user) return <NotPermitted />;
  const [rows, services] = await Promise.all([
    listIntegrations(userCtx(user)),
    prisma.service.findMany({ where: { archivedAt: null }, select: { id: true, key: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Integrations" description="API keys for tools that send alerts and deploy events.">
        <CreateIntegration services={services} appUrl={env().APP_URL.replace(/\/$/, "")} />
      </PageHeader>
      {rows.length === 0 ? <EmptyState title="Connect a monitoring tool to receive alerts." /> : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>Service</TableHead><TableHead>Last used</TableHead><TableHead>Status</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="font-medium">{i.name}</TableCell>
                  <TableCell>{TYPE_LABEL[i.type] ?? i.type}</TableCell>
                  <TableCell>{i.service ? <ServiceChip name={i.service.name} serviceKey={i.service.key} /> : "Any"}</TableCell>
                  <TableCell>{i.lastUsedAt ? <RelativeTime iso={i.lastUsedAt.toISOString()} timeZone={user.timezone} /> : "Never"}</TableCell>
                  <TableCell><Badge variant={i.revokedAt ? "outline" : "secondary"}>{i.revokedAt ? "Revoked" : "Active"}</Badge></TableCell>
                  <TableCell className="text-right">{!i.revokedAt && <RevokeIntegration id={i.id} name={i.name} />}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
