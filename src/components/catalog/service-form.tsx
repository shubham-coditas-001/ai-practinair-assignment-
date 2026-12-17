"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { suggestKey } from "@/server/catalog/schemas";
import { createServiceAction, updateServiceAction } from "./actions";
import { Field, PickMany, SelectField, type Option } from "./fields";

export type ServiceValues = {
  id?: string; key: string; name: string; description: string; teamId: string; tier: string; customerFacing: boolean;
  runbookUrl: string; healthUrl: string; escalationPolicyId: string; dependsOnIds: string[];
};
const EMPTY: ServiceValues = {
  key: "", name: "", description: "", teamId: "", tier: "high", customerFacing: false, runbookUrl: "", healthUrl: "", escalationPolicyId: "", dependsOnIds: [],
};
const TIERS: Option[] = [{ id: "critical", name: "Critical" }, { id: "high", name: "High" }, { id: "low", name: "Low" }];

/** Creates a service, or edits the given one. */
export function ServiceFormButton({ service, options }: {
  service?: ServiceValues;
  options: { teams: Option[]; policies: Option[]; services: (Option & { key: string })[] };
}) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(service ?? EMPTY);
  const [keyEdited, setKeyEdited] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof ServiceValues>(k: K, value: ServiceValues[K]) => setV((old) => ({ ...old, [k]: value }));

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) return;
    setV(service ?? EMPTY);
    setKeyEdited(false);
    setErrors({});
    setMessage("");
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = service ? await updateServiceAction(v) : await createServiceAction(v);
      if (!r.ok) {
        setErrors(r.fields ?? {});
        setMessage(r.message);
        return;
      }
      toast.success(service ? "Service saved" : "Service added");
      setOpen(false);
      if (!service) router.push(`/services/${r.data.key}`);
    });
  }
  const note = (id: keyof ServiceValues) => ({ id: `service-${id}`, "aria-invalid": !!errors[id], "aria-describedby": errors[id] ? `service-${id}-note` : undefined });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild><Button variant={service ? "outline" : "default"}>{service ? "Edit service" : "Add service"}</Button></SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{service ? `Edit ${service.name}` : "Add service"}</SheetTitle>
          <SheetDescription>The owner team and escalation policy decide who gets paged.</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} noValidate className="space-y-4 px-4">
          {message && <p role="alert" className="text-destructive text-sm">{message}</p>}
          <Field id="service-name" label="Name" error={errors.name}>
            <Input {...note("name")} value={v.name} maxLength={80} onChange={(e) => {
              const name = e.target.value;
              setV((old) => ({ ...old, name, key: service || keyEdited ? old.key : suggestKey(name) }));
            }} />
          </Field>
          <Field id="service-key" label="Key" error={errors.key} help="Monitors send this key. It cannot be changed later.">
            <Input {...note("key")} aria-describedby="service-key-note" className="font-mono" value={v.key} disabled={!!service} onChange={(e) => { setKeyEdited(true); set("key", e.target.value); }} />
          </Field>
          <Field id="service-description" label="Description" error={errors.description}>
            <Textarea {...note("description")} value={v.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <SelectField id="service-teamId" label="Owner team" value={v.teamId} onChange={(x) => set("teamId", x)} options={options.teams} error={errors.teamId} />
          <SelectField id="service-tier" label="Tier" value={v.tier} onChange={(x) => set("tier", x)} options={TIERS} error={errors.tier} />
          <SelectField id="service-escalationPolicyId" label="Escalation policy" value={v.escalationPolicyId} onChange={(x) => set("escalationPolicyId", x)} options={options.policies} error={errors.escalationPolicyId} />
          <div className="flex items-center gap-3">
            <Switch id="service-customerFacing" checked={v.customerFacing} onCheckedChange={(x) => set("customerFacing", x)} />
            <Label htmlFor="service-customerFacing">Customers use this service directly</Label>
          </div>
          <PickMany
            id="service-dependsOnIds" label="Depends on" empty="No dependencies" value={v.dependsOnIds} onChange={(x) => set("dependsOnIds", x)}
            options={options.services.filter((s) => s.id !== service?.id).map((s) => ({ ...s, hint: s.key }))} error={errors.dependsOnIds}
          />
          <Field id="service-runbookUrl" label="Runbook link (optional)" error={errors.runbookUrl}>
            <Input {...note("runbookUrl")} type="url" placeholder="https://" value={v.runbookUrl} onChange={(e) => set("runbookUrl", e.target.value)} />
          </Field>
          <Field id="service-healthUrl" label="Health check link (optional)" error={errors.healthUrl}>
            <Input {...note("healthUrl")} type="url" placeholder="https://" value={v.healthUrl} onChange={(e) => set("healthUrl", e.target.value)} />
          </Field>
          <SheetFooter className="px-0"><Button type="submit" disabled={pending}>{pending ? "Saving…" : service ? "Save service" : "Add service"}</Button></SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
