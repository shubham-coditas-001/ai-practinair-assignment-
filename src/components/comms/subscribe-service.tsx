import { userCtx } from "@/lib/ctx";
import { requirePageUser } from "@/server/auth/session";
import { isSubscribed } from "@/server/comms/service";
import { SubscribeButton } from "./subscribe-button";

/** Async Server Component owned by MOD-09. Loads its own data. */
export async function SubscribeService({ serviceId }: { serviceId: string }) {
  const ctx = userCtx(await requirePageUser());
  return <SubscribeButton kind="service" id={serviceId} initial={await isSubscribed(ctx, { serviceId })} />;
}
