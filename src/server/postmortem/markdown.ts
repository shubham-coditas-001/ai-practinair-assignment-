import { formatDateTime, formatDuration } from "@/lib/time";
import { SECTIONS } from "./sections";
import type { PostmortemView } from "./service";

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const dur = (ms: number | null) => (ms === null ? "–" : formatDuration(ms));

export function exportMarkdown(pm: PostmortemView, timeZone: string): string {
  const { metrics: m, durationMs, timeline } = pm.facts;
  const out = [
    `# Postmortem: INC-${pm.incident.number} ${oneLine(pm.incident.title)}`,
    `- Severity: ${pm.incident.severity}\n- Status: ${pm.status.replace("_", " ")}\n- Owner: ${pm.owner.name}\n- Times shown in: ${timeZone}`,
  ];
  for (const s of SECTIONS) {
    out.push(`## ${s.title}`);
    if (s.auto === "duration")
      out.push(`- Duration: ${dur(durationMs)}\n- Time to detect: ${dur(m.ttd)}\n- Time to acknowledge: ${dur(m.tta)}\n- Time to mitigate: ${dur(m.ttm)}\n- Time to resolve: ${dur(m.ttr)}`);
    if (s.auto === "timeline")
      out.push(timeline.map((e) => `- ${formatDateTime(new Date(e.at), timeZone)} — ${oneLine(e.text)}`).join("\n") || "_No events._");
    if (s.auto === "actions") {
      const items = pm.incident.tasks.map((t) => {
        const due = t.dueAt ? `, due ${formatDateTime(t.dueAt, timeZone)}` : "";
        return `- [${t.status === "done" ? "x" : " "}] ${oneLine(t.title)} (${t.owner.name}${due})${t.externalUrl ? ` ${t.externalUrl}` : ""}`;
      });
      out.push(items.join("\n") || `No action needed: ${pm.noActionReason ?? "_not stated_"}`);
    }
    if (s.id === "rootCause" && pm.incident.rootCauseCategory) out.push(`Category: ${pm.incident.rootCauseCategory}`);
    for (const f of s.fields) {
      const text = pm.content[f.key]?.trim();
      if (s.fields.length > 1) out.push(`**${f.label}:** ${text || "_Not written._"}`);
      else if (text || !s.auto) out.push(text || "_Not written._");
    }
  }
  return out.join("\n\n") + "\n";
}
