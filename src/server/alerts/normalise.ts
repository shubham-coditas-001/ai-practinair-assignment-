import { createHash } from "node:crypto";
import type { AlertSeverity, Prisma } from "@prisma/client";
import { z } from "zod";
import { ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";

/** One alert, whatever tool it came from. */
export type NormalisedAlert = {
  source: string;
  serviceKey: string | null;
  severity: AlertSeverity;
  title: string;
  description: string;
  fingerprint: string | null;
  occurredAt: Date;
  resolved: boolean;
  raw: Prisma.InputJsonValue;
};

const SEVERITY: Record<string, AlertSeverity> = {
  critical: "critical", fatal: "critical", emergency: "critical", page: "critical", p1: "critical",
  high: "high", error: "high", major: "high", p2: "high",
  warning: "warning", warn: "warning", medium: "warning", minor: "warning", p3: "warning",
  info: "info", information: "info", informational: "info", low: "info", debug: "info", none: "info", p4: "info", p5: "info",
};
/** Unknown values become warning and are logged. */
export function mapSeverity(value: string | undefined): AlertSeverity {
  const key = (value ?? "").trim().toLowerCase();
  const mapped = Object.hasOwn(SEVERITY, key) ? SEVERITY[key] : undefined;
  if (!mapped) logger.warn({ severity: key.slice(0, 50) }, "unknown alert severity, using warning");
  return mapped ?? "warning";
}

export const hashFingerprint = (serviceKey: string, title: string) => createHash("sha256").update(`${serviceKey}${title}`).digest("hex");

const CLOCK_SKEW_MS = 5 * 60_000;
const YEAR_2000 = Date.UTC(2000, 0, 1);
/** Missing, unusable or far-future times become now. */
export function cleanTime(value: Date | undefined, now: Date): Date {
  if (!value || value.getTime() < YEAR_2000 || value.getTime() > now.getTime() + CLOCK_SKEW_MS) return now;
  return value;
}

const text = (max: number) =>
  z.string().nullish().transform((v) => v?.trim().slice(0, max) || undefined);
const isResolved = (s: string | undefined) => ["resolved", "ok", "recovered", "recovery", "closed"].includes((s ?? "").toLowerCase());

/** The generic format. Adapters translate into it, so every tool gets the same checks. */
const generic = z
  .object({
    service_key: text(100),
    severity: text(50),
    title: text(300),
    description: text(5000),
    fingerprint: text(300),
    occurred_at: z.string().nullish().transform((v) => (v ? new Date(v) : undefined)).refine((d) => !d || !Number.isNaN(d.getTime()), "Use an ISO 8601 date and time."),
    status: text(30),
    source: text(50),
  })
  .superRefine((a, ctx) => {
    const need = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const resolved = isResolved(a.status);
    if (!a.title && !(resolved && a.fingerprint)) need("title", "Title is required.");
    if (!a.severity && !resolved) need("severity", "Severity is required.");
  });
export type GenericAlert = z.input<typeof generic>;

export function normalise(item: GenericAlert, o: { now: Date; source: string; raw?: unknown }): NormalisedAlert {
  const a = generic.parse(item);
  return {
    source: a.source ?? o.source,
    serviceKey: a.service_key ?? null,
    severity: a.severity ? mapSeverity(a.severity) : "warning",
    title: a.title ?? "",
    description: a.description ?? "",
    fingerprint: a.fingerprint ?? null,
    occurredAt: cleanTime(a.occurred_at, o.now),
    resolved: isResolved(a.status),
    raw: (o.raw ?? item) as Prisma.InputJsonValue,
  };
}

// --- Adapters (FR-4.3). Each takes the tool's webhook body and returns generic alerts with their raw part. ---

const str = z.union([z.string(), z.number(), z.boolean()]).nullish().transform((v) => (v === null || v === undefined ? undefined : String(v)));
const strings = z.record(z.string(), str).nullish().transform((v) => v ?? {});
type Item = { alert: GenericAlert; raw: unknown };

const prometheus = z.object({
  alerts: z.array(z.looseObject({ status: str, labels: strings, annotations: strings, startsAt: str, fingerprint: str })).max(500),
});
/** Alertmanager and Grafana unified alerting share this format. */
function fromPrometheus(body: unknown): Item[] {
  return prometheus.parse(body).alerts.map((a) => ({
    raw: a,
    alert: {
      service_key: a.labels.service_key ?? a.labels.service ?? a.labels.job,
      severity: a.labels.severity ?? a.labels.priority ?? "unknown",
      title: a.annotations.summary ?? a.labels.alertname,
      description: a.annotations.description ?? a.annotations.message,
      fingerprint: a.fingerprint,
      occurred_at: a.startsAt,
      status: a.status,
    },
  }));
}

const datadog = z.looseObject({
  title: str, body: str, alert_id: str, aggreg_key: str, alert_type: str, alert_transition: str, date: str, service: str,
  tags: z.union([z.string(), z.array(z.string())]).nullish(),
});
function fromDatadog(body: unknown): Item[] {
  const d = datadog.parse(body);
  const tags = Array.isArray(d.tags) ? d.tags : (d.tags ?? "").split(",");
  const tag = (k: string) => tags.map((t) => t.trim()).find((t) => t.startsWith(`${k}:`))?.slice(k.length + 1);
  const recovered = /recover/i.test(d.alert_transition ?? "") || d.alert_type === "success";
  const millis = d.date && /^\d{12,14}$/.test(d.date) ? new Date(Number(d.date)).toISOString() : d.date;
  return [{
    raw: body,
    alert: {
      service_key: tag("service") ?? d.service,
      severity: tag("severity") ?? d.alert_type ?? "unknown",
      title: d.title?.replace(/^(\[[^\]]*\]\s*)+/, ""),
      description: d.body,
      fingerprint: d.aggreg_key ?? d.alert_id,
      occurred_at: millis,
      status: recovered ? "resolved" : "firing",
    },
  }];
}

const sentryIssue = z.looseObject({ id: str, issue_id: str, title: str, culprit: str, level: str, project: z.unknown().optional(), tags: z.unknown().optional(), datetime: str, lastSeen: str, web_url: str });
const sentry = z.looseObject({
  action: str, project_slug: str,
  data: z.looseObject({ issue: sentryIssue.nullish(), event: sentryIssue.nullish() }, { message: "An issue or event is required." }),
});
function fromSentry(body: unknown): Item[] {
  const s = sentry.parse(body);
  const issue = s.data.issue ?? s.data.event;
  if (!issue) throw new ValidationError("Send a Sentry issue or event alert.", { data: "An issue or event is required." });
  const tag = (z.array(z.tuple([z.string(), z.string()])).safeParse(issue.tags).data ?? []).find(([k]) => k === "service")?.[1];
  const slug = z.object({ slug: z.string() }).safeParse(issue.project).data?.slug;
  const id = issue.issue_id ?? issue.id;
  return [{
    raw: body,
    alert: {
      service_key: tag ?? slug ?? s.project_slug,
      severity: issue.level ?? "unknown",
      title: issue.title,
      description: [issue.culprit, issue.web_url].filter(Boolean).join("\n"),
      fingerprint: id ? `sentry-${id}` : undefined,
      occurred_at: issue.datetime ?? issue.lastSeen,
      status: s.action === "resolved" ? "resolved" : "firing",
    },
  }];
}

/** Splits a webhook body into alerts. `many` tells the caller to answer with a list. */
export function adapt(type: string, body: unknown): { many: boolean; items: Item[] } {
  switch (type) {
    case "alertmanager":
    case "grafana":
      return { many: true, items: fromPrometheus(body) };
    case "datadog":
      return { many: false, items: fromDatadog(body) };
    case "sentry":
      return { many: false, items: fromSentry(body) };
    default:
      if (typeof body !== "object" || body === null || Array.isArray(body)) throw new ValidationError("Send one alert as a JSON object.");
      return { many: false, items: [{ alert: body as GenericAlert, raw: body }] };
  }
}
