import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** 503 only when the database is down: a stale worker must not restart a healthy web process. */
export async function GET() {
  const version = process.env.APP_VERSION ?? "dev";
  try {
    const last = await prisma.workerHeartbeat.findFirst({ orderBy: { beatAt: "desc" } });
    const fresh = !!last && Date.now() - last.beatAt.getTime() < 90_000;
    return Response.json({ status: "ok", db: "ok", worker: fresh ? "ok" : "stale", version });
  } catch {
    return Response.json({ status: "error", db: "unreachable", worker: "unknown", version }, { status: 503 });
  }
}
