"use client";

import { Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createIntegrationAction, revokeIntegrationAction } from "./actions";
import { CopyButton } from "./copy-button";
import { Field } from "./field";

const TYPE_LABEL: Record<string, string> = {
  generic: "Generic webhook", alertmanager: "Prometheus Alertmanager", grafana: "Grafana", datadog: "Datadog", sentry: "Sentry", simulator: "Simulator", uptime: "Uptime checker",
};
const TYPES = ["generic", "alertmanager", "grafana", "datadog", "sentry"];

/** A request that works for the chosen type, so the key can be tried at once. */
function curlSample(url: string, apiKey: string, type: string, serviceKey: string) {
  const alert = { title: "Test alert", service: serviceKey, severity: "info" };
  const body =
    type === "alertmanager" || type === "grafana"
      ? { alerts: [{ status: "firing", labels: { alertname: alert.title, service: alert.service, severity: alert.severity }, annotations: {} }] }
      : type === "datadog"
        ? { title: alert.title, alert_type: "info", tags: `service:${serviceKey}` }
        : type === "sentry"
          ? { action: "created", data: { issue: { id: "test", title: alert.title, level: "info", project: { slug: serviceKey } } } }
          : { service_key: serviceKey, severity: alert.severity, title: alert.title };
  return `curl -X POST ${url}/api/v1/alerts \\\n  -H "Content-Type: application/json" \\\n  -H "X-API-Key: ${apiKey}" \\\n  -d '${JSON.stringify(body)}'`;
}

export function CreateIntegration({ services, appUrl }: { services: { id: string; key: string; name: string }[]; appUrl: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<{ apiKey: string; curl: string } | null>(null);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const serviceId = String(f.get("serviceId"));
    const type = String(f.get("type"));
    start(async () => {
      const r = await createIntegrationAction({ name: String(f.get("name")), type, serviceId: serviceId === "any" ? undefined : serviceId });
      if (!r.ok) return setErrors(r.fields ?? { _: r.message });
      const serviceKey = services.find((s) => s.id === serviceId)?.key ?? services[0]?.key ?? "your-service-key";
      setCreated({ apiKey: r.data.apiKey, curl: curlSample(appUrl, r.data.apiKey, type, serviceKey) });
      toast.success("Integration created.");
    });
  };
  const change = (o: boolean) => {
    setOpen(o);
    setErrors({});
    setCreated(null);
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild><Button><Plus aria-hidden /> Add integration</Button></DialogTrigger>
      {/* Once the key is shown, only the Done button or X closes the dialog. */}
      <DialogContent onInteractOutside={(e) => created && e.preventDefault()} onEscapeKeyDown={(e) => created && e.preventDefault()}>
        {created ? (
          <div className="min-w-0 space-y-4">
            <DialogHeader>
              <DialogTitle>Copy your API key now</DialogTitle>
              <DialogDescription>This is the only time it is shown. If you lose it, revoke it and create another.</DialogDescription>
            </DialogHeader>
            <div className="flex items-center gap-1"><code className="bg-muted flex-1 rounded-md p-2 font-mono text-xs break-all">{created.apiKey}</code><CopyButton value={created.apiKey} label="Copy API key" /></div>
            <div className="space-y-1">
              <div className="flex items-center justify-between"><span className="text-sm font-medium">Try it</span><CopyButton value={created.curl} label="Copy curl command" /></div>
              <pre className="bg-muted overflow-x-auto rounded-md p-2 font-mono text-xs">{created.curl}</pre>
            </div>
            <DialogFooter><Button onClick={() => change(false)}>Done</Button></DialogFooter>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            <DialogHeader>
              <DialogTitle>Add integration</DialogTitle>
              <DialogDescription>Creates an API key for one monitoring tool.</DialogDescription>
            </DialogHeader>
            <Field id="integration-name" label="Name" error={errors.name}>
              <Input id="integration-name" name="name" maxLength={100} placeholder="Production Alertmanager" aria-invalid={!!errors.name} aria-describedby="integration-name-error" />
            </Field>
            <Field id="integration-type" label="Type" error={errors.type}>
              <Select name="type" defaultValue="generic">
                <SelectTrigger id="integration-type" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{TYPES.map((t) => <SelectItem key={t} value={t}>{TYPE_LABEL[t]}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field id="integration-service" label="Service" error={errors.serviceId}>
              <Select name="serviceId" defaultValue="any">
                <SelectTrigger id="integration-service" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any service (named in each alert)</SelectItem>
                  {services.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            {errors._ && <p role="alert" className="text-destructive text-sm">{errors._}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => change(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create key"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function RevokeIntegration({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button variant="outline" size="sm" disabled={pending} aria-label={`Revoke ${name}`}>Revoke</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revoke the key for {name}?</AlertDialogTitle>
          <AlertDialogDescription>Alerts from this tool will be rejected immediately. This cannot be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => start(async () => {
              const r = await revokeIntegrationAction({ id });
              if (r.ok) toast.success("Key revoked.");
              else toast.error(r.message);
            })}
          >
            Revoke key
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
