import { TriangleAlert } from "lucide-react";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { NotPermitted } from "@/components/shared/states";
import { Simulator } from "@/components/simulator/simulator";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { userCtx } from "@/lib/ctx";
import { env } from "@/lib/env";
import { requirePageAdmin } from "@/server/auth/session";
import { listServiceOptions } from "@/server/catalog/service";

export const metadata = { title: "Simulator" };

export default async function SimulatorPage() {
  if (!env().SIMULATOR_ENABLED) notFound();
  const user = await requirePageAdmin();
  if (!user) return <NotPermitted />;
  const services = await listServiceOptions(userCtx(user));
  return (
    <>
      <PageHeader title="Simulator" description="Sends real requests to the alert and deploy webhooks." />
      <Alert><TriangleAlert aria-hidden /><AlertTitle className="line-clamp-none">Simulator. Alerts sent here page the people on call in this environment.</AlertTitle></Alert>
      <Simulator services={services} appUrl={env().APP_URL.replace(/\/$/, "")} />
    </>
  );
}
