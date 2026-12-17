import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { systemCtx, type Ctx } from "@/lib/ctx";
import { logger } from "@/lib/logger";
import { withSpan } from "@/lib/telemetry";
import { ingestAlert } from "./service";

const TIMEOUT_MS = 5000;
const FAILURES_TO_ALERT = 3;
/** A little under the one-minute schedule, so two workers never check the same service in one round. */
const MIN_GAP_MS = 50_000;

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, bits, "ipv4");
/** Only global unicast (2000::/3) is public; these parts of it embed or tunnel other addresses. */
const v6Public = new BlockList();
v6Public.addSubnet("2000::", 3, "ipv6");
const v6Tunnel = new BlockList();
v6Tunnel.addSubnet("2001::", 23, "ipv6");
v6Tunnel.addSubnet("2002::", 16, "ipv6");

/** False for private, loopback, link-local, metadata and reserved addresses. IPv4-mapped IPv6 counts as not public. */
export function isPublicAddress(ip: string): boolean {
  if (isIP(ip) === 4) return !blocked.check(ip, "ipv4");
  return isIP(ip) === 6 && v6Public.check(ip, "ipv6") && !v6Tunnel.check(ip, "ipv6");
}

/** Internal hosts an operator allows on purpose: UPTIME_ALLOWED_HOSTS=a.internal,b.internal */
const allowed = (host: string) => (process.env.UPTIME_ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).includes(host.toLowerCase());

/** Checks the address the socket really connects to, so DNS cannot change between check and use. */
const safeLookup: LookupFunction = (host, options, done) =>
  dnsLookup(host, { ...options, all: true }, (err, addresses) => {
    if (err) return done(err, "");
    if (!allowed(host) && (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))))
      return done(new Error("The address is private or reserved."), "");
    if (options.all) done(null, addresses);
    else done(null, addresses[0].address, addresses[0].family);
  });

/** Null when healthy (2xx), otherwise the reason. Redirects are not followed. */
export async function probe(rawUrl: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return "The health URL is not valid.";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "Only http and https are allowed.";
  // An IP address in the URL skips DNS, so it is checked here.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host) && !allowed(host)) return "The address is private or reserved.";
  return new Promise((resolve) => {
    const req = (url.protocol === "https:" ? https : http).get(
      url,
      { lookup: safeLookup, agent: false, signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "User-Agent": "IncidentHub-Uptime" } },
      (res) => {
        const status = res.statusCode ?? 0;
        resolve(status >= 200 && status < 300 ? null : `The health check returned HTTP ${status}.`);
        res.destroy();
      },
    );
    req.on("error", (e) => resolve(e.name === "AbortError" || e.name === "TimeoutError" ? "The health check timed out after 5 seconds." : e.message));
  });
}

/** FR-4.9. Run once a minute. Alerts after 3 failures in a row and resolves the alert on recovery. */
export function runUptimeChecks(ctx: Ctx = systemCtx(), check: (url: string) => Promise<string | null> = probe): Promise<void> {
  return withSpan("alerts.uptime", {}, async () => {
    const services = await ctx.db.service.findMany({ where: { archivedAt: null, healthUrl: { not: null } }, select: { id: true, key: true, name: true, healthUrl: true } });
    const results = await Promise.allSettled(
      services.map(async (s) => {
        const now = ctx.now();
        await ctx.db.uptimeState.createMany({ data: [{ serviceId: s.id }], skipDuplicates: true });
        const claim = await ctx.db.uptimeState.updateMany({
          where: { serviceId: s.id, OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: new Date(now.getTime() - MIN_GAP_MS) } }] },
          data: { lastCheckedAt: now },
        });
        if (!claim.count) return;
        const error = await check(s.healthUrl!);
        const before = await ctx.db.uptimeState.findUniqueOrThrow({ where: { serviceId: s.id } });
        const failures = error ? before.consecutiveFailures + 1 : 0;
        // The alert first: if it fails, the count is unchanged and the next round tries again.
        if (failures >= FAILURES_TO_ALERT || (!error && before.consecutiveFailures >= FAILURES_TO_ALERT)) {
          await ingestAlert(ctx, {
            source: "uptime", serviceKey: s.key, severity: "critical", title: `${s.name} health check is failing`, description: error ?? "",
            fingerprint: `uptime-${s.key}`, occurredAt: now, resolved: !error, raw: { error, failures },
          });
        }
        await ctx.db.uptimeState.update({ where: { serviceId: s.id }, data: { consecutiveFailures: failures, lastError: error } });
      }),
    );
    for (const r of results) if (r.status === "rejected") logger.error({ err: r.reason }, "uptime check failed");
  });
}
