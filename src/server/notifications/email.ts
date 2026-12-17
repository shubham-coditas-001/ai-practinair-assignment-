import { env } from "@/lib/env";
import { createAckToken } from "./ack-token";
import type { NotificationPayload } from "./service";

const escape = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
// Light-theme token values from globals.css. Email clients do not support CSS variables.
const COLOR: Record<string, string> = {
  SEV1: "#b91c1c", SEV2: "#c2410c", SEV3: "#a16207", SEV4: "#1d4ed8",
  critical: "#b91c1c", high: "#c2410c", warning: "#a16207", info: "#1d4ed8",
};
const LEAD: Record<string, string> = {
  page: "You are being paged. Acknowledge to stop the escalation.",
  "incident.role_assigned": "You were assigned a role on an incident.",
  "incident.responder_added": "You were added to an incident.",
  "update.published": "A new status update was published.",
  "update.overdue": "A status update is overdue.",
  "postmortem.assigned": "You own a postmortem.",
  "postmortem.due_soon": "A postmortem is due soon.",
  "escalation.exhausted": "A page needs an Admin's attention.",
  "delivery.failed": "A page could not be delivered.",
};

export function renderEmail(type: string, p: NotificationPayload, now: Date) {
  const base = env().APP_URL.replace(/\/$/, "");
  const isPage = type === "page" && !!p.pageId;
  // Only app-relative links are trusted.
  const link = base + (p.link.startsWith("/") && !p.link.startsWith("//") ? p.link : "/");
  const url = isPage ? `${base}/ack/${createAckToken(p.pageId!, now)}` : link;
  const button = isPage ? "Review and acknowledge" : "Open in IncidentHub";
  const subject = `${p.severity ? `[${p.severity}] ` : ""}${p.service ? `${p.service}: ` : ""}${p.title}`.replace(/[\r\n]+/g, " ").slice(0, 250);
  const lead = LEAD[type] ?? "You have a new notification.";
  const footer = isPage
    ? "You received this because you are the escalation target. Pages cannot be turned off."
    : `You received this because of your role or subscriptions. Preferences: ${base}/profile`;
  const facts = [p.severity && `Severity: ${p.severity}`, p.service && `Service: ${p.service}`].filter((x): x is string => !!x);
  const text = [lead, "", p.title, ...facts, ...(p.body ? ["", p.body] : []), "", `${button}: ${url}`, ...(isPage ? [`Details: ${link}`] : []), "", footer].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:16px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#18181b;font-size:16px;line-height:1.5"><div style="max-width:560px;margin:0 auto">
<p style="margin:0 0 12px">${escape(lead)}</p>
<p style="margin:0 0 12px;padding-left:12px;border-left:4px solid ${COLOR[p.severity ?? ""] ?? "#52525b"}"><strong>${escape(p.title)}</strong>${facts.map((f) => `<br>${escape(f)}`).join("")}</p>
${p.body ? `<p style="margin:0 0 12px;white-space:pre-wrap">${escape(p.body)}</p>` : ""}
<p style="margin:20px 0"><a href="${escape(url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#18181b;color:#ffffff;text-decoration:none">${button}</a></p>
<p style="margin:24px 0 0;font-size:13px;color:#52525b">${escape(footer)}</p></div></body></html>`;
  return { subject, text, html };
}
