import Link from "next/link";
import { DeclareButton } from "@/components/incidents/declare-button";
import { SeverityBadge, StatusBadge } from "@/components/shared/badges";
import { ServiceChip } from "@/components/shared/service-chip";
import { RelativeTime } from "@/components/shared/time";
import { Button } from "@/components/ui/button";
import type { getAlert } from "@/server/alerts/service";
import { AcknowledgeButton } from "./acknowledge-button";
import { RawPayload } from "./alert-sheet";
import { CopyButton } from "./copy-button";

const PAGE_STATUS = { sent: "waiting for an answer", acknowledged: "acknowledged", escalated: "escalated", cancelled: "cancelled" };

type Row = { id: string; title: string; serviceId: string; suggestedSeverity: string | null; status: string; incident: { number: number } | null };
/** Acknowledge, and either "Declare incident" or a link to the incident. */
export function AlertActions({ alert, canRespond }: { alert: Row; canRespond: boolean }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {canRespond && alert.status === "triggered" && <AcknowledgeButton alertId={alert.id} title={alert.title} />}
      {alert.incident ? (
        <Button asChild size="sm" variant="outline"><Link href={`/incidents/${alert.incident.number}`}>View INC-{alert.incident.number}</Link></Button>
      ) : (
        canRespond && alert.status !== "resolved" && (
          <DeclareButton size="sm" alert={{ id: alert.id, title: alert.title, serviceId: alert.serviceId, suggestedSeverity: alert.suggestedSeverity }} />
        )
      )}
    </div>
  );
}

export function AlertDetail({ alert: a, timeZone, canRespond }: { alert: Awaited<ReturnType<typeof getAlert>>; timeZone: string; canRespond: boolean }) {
  const time = (d: Date) => <RelativeTime iso={d.toISOString()} timeZone={timeZone} />;
  const facts: [string, React.ReactNode][] = [
    ["Service", <ServiceChip key="s" name={a.service.name} serviceKey={a.service.key} />],
    ["Source", a.source],
    ...(a.reportedByName ? [["Reported by", a.reportedByName] as [string, React.ReactNode]] : []),
    ["First seen", time(a.receivedAt)],
    ["Last seen", time(a.lastSeenAt)],
    ["Count", a.count],
    ...(a.ackedAt ? [["Acknowledged", <span key="a">{time(a.ackedAt)}{a.ackedByName && ` by ${a.ackedByName}`}</span>] as [string, React.ReactNode]] : []),
    ...(a.resolvedAt ? [["Resolved", time(a.resolvedAt)] as [string, React.ReactNode]] : []),
    ["Fingerprint", <span key="f" className="flex items-center gap-1"><code className="font-mono text-xs break-all">{a.fingerprint}</code><CopyButton value={a.fingerprint} label="Copy fingerprint" /></span>],
  ];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2"><SeverityBadge severity={a.severity} /><StatusBadge status={a.status} /></div>
      <AlertActions alert={a} canRespond={canRespond} />
      {a.description && <p className="break-words whitespace-pre-wrap">{a.description}</p>}
      <dl className="grid grid-cols-[8rem_1fr] items-center gap-x-4 gap-y-2">
        {facts.map(([label, value]) => (
          <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <section className="space-y-1">
        <h3 className="font-semibold">What happened</h3>
        <p>{a.triageOutcome ?? "No triage result was recorded."}</p>
      </section>
      <section className="space-y-2">
        <h3 className="font-semibold">Pages</h3>
        {a.pages.length === 0 ? <p className="text-muted-foreground">Nobody was paged for this alert.</p> : (
          <ul className="space-y-1">
            {a.pages.map((p) => <li key={p.id}>Level {p.level}: {p.user.name}, {PAGE_STATUS[p.status]} · {time(p.sentAt)}</li>)}
          </ul>
        )}
      </section>
      <RawPayload json={JSON.stringify(a.rawPayload, null, 2)} />
    </>
  );
}
