import { auth } from "@/auth";
import { runApi } from "@/lib/api";
import { prisma } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { id as idSchema } from "@/lib/schemas";
import { requireUser } from "@/server/auth/session";
import { subscribeHints } from "@/server/situation/listener";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HEARTBEAT_MS = 20_000;

/** Server-sent change hints for one incident. They carry only a type; the page refetches with its own access checks. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return runApi(async () => {
    const user = await requireUser();
    const expires = new Date((await auth())?.expires ?? Date.now() + 3600_000).getTime();
    const parsed = idSchema.safeParse((await params).id);
    const incident = parsed.success && (await prisma.incident.findFirst({ where: { id: parsed.data, deletedAt: null }, select: { id: true } }));
    if (!incident) throw new NotFoundError("Incident not found.");

    const encoder = new TextEncoder();
    let stop = () => {};
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c), cancel: () => stop() });
    const send = (event: string, data: object) => {
      try {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      } catch {
        stop();
      }
    };
    const end = () => {
      stop();
      try {
        controller.close();
      } catch {
        // Already closed by the browser.
      }
    };

    // Throws when the listener cannot connect, so the browser falls back to polling.
    const unsubscribe = await subscribeHints({
      onHint: (h) => h.incidentId === incident.id && send("hint", { type: h.type }),
      onLost: end,
    });
    /** A heartbeat the browser can see, and the point where an ended session or deactivated user is cut off. */
    const beat = setInterval(async () => {
      const ok = await prisma.user.count({ where: { id: user.id, active: true } }).catch(() => 0);
      if (!ok || Date.now() >= expires) end();
      else send("ping", {});
    }, HEARTBEAT_MS);
    stop = () => {
      clearInterval(beat);
      unsubscribe();
    };
    if (request.signal.aborted) end();
    else request.signal.addEventListener("abort", end);
    send("ready", {});
    return new Response(body, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
    });
  });
}
