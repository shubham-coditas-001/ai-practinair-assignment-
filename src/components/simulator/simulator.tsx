"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Field, SelectField, type Option } from "@/components/catalog/fields";
import { SeverityBadge } from "@/components/shared/badges";
import { EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ENDPOINT, SCENARIOS, type AlertPayload, type DeployPayload, type SimRequest } from "@/server/simulator/scenarios";
import type { SimResult } from "@/server/simulator/service";
import { sendSimulatedAction } from "./actions";

type Entry = SimResult & { id: number; request: SimRequest };
const SEVERITIES: Option[] = [{ id: "critical", name: "Critical" }, { id: "high", name: "High" }, { id: "warning", name: "Warning" }, { id: "info", name: "Info" }];

export function Simulator({ services, appUrl }: { services: { key: string; name: string }[]; appUrl: string }) {
  const [log, setLog] = useState<Entry[]>([]);
  const [progress, setProgress] = useState("");
  const [running, setRunning] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const first = services[0]?.key ?? "";
  const [alert, setAlert] = useState<AlertPayload>({ service_key: first, severity: "warning", title: "Simulated alert", fingerprint: "sim-custom", status: "firing" });
  const [deploy, setDeploy] = useState<DeployPayload>({ service_key: first, version: "v1.0.0", author: "Simulator" });
  const options = services.map((s) => ({ id: s.key, name: s.name }));

  /** Stops at the first request that fails. */
  async function run(id: string, steps: SimRequest[]) {
    setRunning(id);
    setErrors({});
    try {
      for (const [i, request] of steps.entries()) {
        setProgress(`Step ${i + 1} of ${steps.length}: sending ${request.kind}`);
        const r = await sendSimulatedAction(request);
        if (!r.ok) {
          setErrors(Object.fromEntries(Object.entries(r.fields ?? {}).map(([k, v]) => [k.replace("payload.", `${id}.`), v])));
          toast.error(r.message);
          return;
        }
        setLog((old) => [{ ...r.data, id: old.length, request }, ...old]);
        if (r.data.status < 200 || r.data.status > 299) return;
      }
    } catch {
      toast.error("The request could not be sent. Try again.");
    } finally {
      setRunning(null);
      setProgress("");
    }
  }

  const json = JSON.stringify(alert, null, 2);
  const curl = `curl -X POST ${appUrl}${ENDPOINT.alert} -H 'Content-Type: application/json' -H "X-API-Key: $API_KEY" -d '${JSON.stringify(alert).replaceAll("'", "'\\''")}'`;
  const copy = () => navigator.clipboard.writeText(curl).then(() => toast.success("Copied. Set API_KEY before you run it."), () => toast.error("Could not copy."));

  return (
    <>
      <section className="space-y-3" aria-labelledby="scenarios">
        <h2 id="scenarios" className="text-lg font-medium">Scenarios</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {SCENARIOS.map((s) => (
            <Card key={s.id}>
              <CardHeader><CardTitle><h3>{s.title}</h3></CardTitle><CardDescription>{s.summary}</CardDescription></CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p><span className="font-medium">What should happen:</span> {s.expected}</p>
                <Button onClick={() => run(s.id, s.steps)} disabled={running !== null} aria-label={`Run ${s.title}`}>{running === s.id ? "Running…" : "Run"}</Button>
                {running === s.id && <p className="text-muted-foreground" role="status">{progress}</p>}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-3" aria-labelledby="log">
        <h2 id="log" className="text-lg font-medium">Results</h2>
        {!log.length ? <EmptyState title="Run a scenario to see each request and its answer here." /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Time</TableHead><TableHead>Request</TableHead><TableHead>Answer</TableHead></TableRow></TableHeader>
            <TableBody>
              {log.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="tabular-nums">{new Date(e.at).toLocaleTimeString()}</TableCell>
                  <TableCell className="whitespace-normal">
                    {e.request.kind === "alert" ? (
                      <span className="flex flex-wrap items-center gap-2"><SeverityBadge severity={e.request.payload.severity} />{e.request.payload.title} ({e.request.payload.status})</span>
                    ) : `Deploy ${e.request.payload.version}`}
                    <span className="text-muted-foreground block font-mono text-xs">POST {ENDPOINT[e.request.kind]} · {e.request.payload.service_key}</span>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <span className="font-mono">{e.status || "No answer"}</span> · {e.message}
                    {e.alertId && <> · <Link className="underline" href={`/alerts?alert=${e.alertId}`}>View alert</Link></>}
                    {e.incidentNumber && <> · <Link className="underline" href={`/incidents/${e.incidentNumber}`}>View INC-{e.incidentNumber}</Link></>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle><h2>Custom alert</h2></CardTitle></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void run("alert", [{ kind: "alert", payload: alert }]); }}>
              <SelectField id="alert-service" label="Service" value={alert.service_key} onChange={(v) => setAlert({ ...alert, service_key: v })} options={options} error={errors["alert.service_key"]} />
              <SelectField id="alert-severity" label="Severity" value={alert.severity} onChange={(v) => setAlert({ ...alert, severity: v as AlertPayload["severity"] })} options={SEVERITIES} />
              <Field id="alert-title" label="Title" error={errors["alert.title"]}><Input id="alert-title" value={alert.title} onChange={(e) => setAlert({ ...alert, title: e.target.value })} /></Field>
              <Field id="alert-fingerprint" label="Fingerprint" help="Alerts with the same fingerprint count as one." error={errors["alert.fingerprint"]}>
                <Input id="alert-fingerprint" aria-describedby="alert-fingerprint-note" className="font-mono" value={alert.fingerprint} onChange={(e) => setAlert({ ...alert, fingerprint: e.target.value })} />
              </Field>
              <RadioGroup aria-label="Status" className="flex gap-4" value={alert.status} onValueChange={(v) => setAlert({ ...alert, status: v === "resolved" ? "resolved" : "firing" })}>
                <div className="flex items-center gap-2"><RadioGroupItem id="alert-firing" value="firing" /><Label htmlFor="alert-firing">Firing</Label></div>
                <div className="flex items-center gap-2"><RadioGroupItem id="alert-resolved" value="resolved" /><Label htmlFor="alert-resolved">Resolved</Label></div>
              </RadioGroup>
              <Button type="submit" disabled={running !== null}>Send alert</Button>
            </form>
            <div className="min-w-0 space-y-3">
              <p className="text-sm font-medium">Request body</p>
              <pre className="bg-muted overflow-x-auto rounded-md p-3 font-mono text-xs" tabIndex={0} aria-label="Request body">{json}</pre>
              <Button type="button" variant="outline" size="sm" onClick={copy}>Copy as curl</Button>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle><h2>Custom deploy</h2></CardTitle></CardHeader>
          <CardContent>
            <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void run("deploy", [{ kind: "deploy", payload: deploy }]); }}>
              <SelectField id="deploy-service" label="Service" value={deploy.service_key} onChange={(v) => setDeploy({ ...deploy, service_key: v })} options={options} error={errors["deploy.service_key"]} />
              <Field id="deploy-version" label="Version" error={errors["deploy.version"]}><Input id="deploy-version" className="font-mono" value={deploy.version} onChange={(e) => setDeploy({ ...deploy, version: e.target.value })} /></Field>
              <Field id="deploy-author" label="Author" error={errors["deploy.author"]}><Input id="deploy-author" value={deploy.author} onChange={(e) => setDeploy({ ...deploy, author: e.target.value })} /></Field>
              <Button type="submit" disabled={running !== null}>Send deploy</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
