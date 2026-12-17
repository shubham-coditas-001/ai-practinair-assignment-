import { handleAlerts } from "@/server/alerts/webhook";

export const dynamic = "force-dynamic";
export const POST = (req: Request) => handleAlerts(req);
