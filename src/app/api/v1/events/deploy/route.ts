import { handleDeploy } from "@/server/alerts/webhook";

export const dynamic = "force-dynamic";
export const POST = (req: Request) => handleDeploy(req);
