"use client";

import type { IncidentSeverity } from "@prisma/client";
import { ChevronDown, Siren } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { declareIncident, loadDeclareOptions } from "@/app/(app)/incidents/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { DeclareOptions } from "@/server/incidents/queries";
import { isMajor, SEVERITIES } from "@/server/incidents/rules";
import { Field, FormDialog } from "./form-dialog";
import { SeverityCards } from "./severity-cards";

export type AlertPrefill = { id: string; title: string; serviceId: string; suggestedSeverity: string | null };
const ME = "me";

export function DeclareDialog({ alert, size }: { alert?: AlertPrefill; size: "sm" | "default" }) {
  const router = useRouter();
  const suggested = SEVERITIES.find((s) => s === alert?.suggestedSeverity) ?? null;
  // State lives outside the dialog content, so closing by accident keeps the draft.
  const blank = { title: alert?.title ?? "", severity: suggested as IncidentSeverity | null, serviceIds: alert ? [alert.serviceId] : [], impact: "", startedAt: "", icId: ME };
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [options, setOptions] = useState<DeclareOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const set = (p: Partial<typeof blank>) => setForm((f) => ({ ...f, ...p }));

  const show = async () => {
    setOpen(true);
    setLoadError(null);
    try {
      const r = await loadDeclareOptions();
      if (r.ok) setOptions(r.data);
      else setLoadError(r.message);
    } catch {
      setLoadError("Services could not be loaded. Close this dialog and try again.");
    }
  };

  const chosen = options?.services.filter((s) => form.serviceIds.includes(s.id)) ?? [];
  const similar = [...new Map(chosen.flatMap((s) => s.open.map((o) => [o.number, { ...o, service: s.name }]))).values()];
  // Paging starts with the first chosen service, which is how the server decides too.
  const paged = options?.services.find((s) => s.id === form.serviceIds[0]);

  return (
    <>
      <Button size={size} onClick={show}><Siren aria-hidden /> Declare incident</Button>
      <FormDialog
        open={open} onOpenChange={setOpen} title="Declare incident" description="You can add everything else later."
        submitLabel={form.severity ? `Declare ${form.severity} incident` : "Declare incident"}
        submit={async () => {
          if (!form.severity) return { ok: false, code: "invalid_payload", message: "Check the highlighted fields.", fields: { severity: "Choose a severity." } };
          return declareIncident({
            title: form.title, severity: form.severity, serviceIds: form.serviceIds, customerImpact: form.impact,
            startedAt: form.startedAt ? new Date(form.startedAt) : undefined, icId: form.icId === ME ? undefined : form.icId, alertId: alert?.id,
          });
        }}
        onDone={({ number }) => {
          setForm(blank);
          router.push(`/incidents/${number}`);
        }}
      >
        {(errors) => (
          <>
            <Field label="Title" htmlFor="declare-title" error={errors.title}>
              <Input id="declare-title" autoFocus required maxLength={200} value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="What is broken?" />
            </Field>
            <Field label="Severity" error={errors.severity}>
              <SeverityCards value={form.severity} onChange={(severity) => set({ severity })} suggested={suggested} />
            </Field>
            <Field label="Affected services" error={errors.serviceIds ?? loadError ?? undefined}>
              {!options && !loadError && <Skeleton className="h-24" />}
              {options?.services.length === 0 && <p className="text-muted-foreground text-sm">No services yet. An Admin must add one first.</p>}
              {!!options?.services.length && (
                <div className="max-h-40 space-y-2 overflow-y-auto rounded-md border p-3">
                  {options.services.map((s) => (
                    <Label key={s.id} className="font-normal">
                      <Checkbox
                        checked={form.serviceIds.includes(s.id)}
                        onCheckedChange={(on) => set({ serviceIds: on ? [...form.serviceIds, s.id] : form.serviceIds.filter((x) => x !== s.id) })}
                      />
                      {s.name}
                    </Label>
                  ))}
                </div>
              )}
            </Field>
            {similar.map((i) => (
              <Alert key={i.number}><AlertDescription className="block">
                <Link className="font-medium underline" href={`/incidents/${i.number}`} onClick={() => setOpen(false)}>INC-{i.number}</Link> is already open for {i.service}: {i.title}
              </AlertDescription></Alert>
            ))}
            <Collapsible>
              <CollapsibleTrigger asChild><Button type="button" variant="ghost" size="sm">More details <ChevronDown aria-hidden /></Button></CollapsibleTrigger>
              <CollapsibleContent className="space-y-4 pt-3">
                <Field label="Customer impact" htmlFor="declare-impact" error={errors.customerImpact}>
                  <Textarea id="declare-impact" value={form.impact} onChange={(e) => set({ impact: e.target.value })} />
                </Field>
                <Field label="Started at" htmlFor="declare-start" error={errors.startedAt} hint="Leave empty for now. Uses this device's time zone.">
                  <Input id="declare-start" type="datetime-local" value={form.startedAt} onChange={(e) => set({ startedAt: e.target.value })} />
                </Field>
                <Field label="Incident Commander" htmlFor="declare-ic" error={errors.userId}>
                  <Select value={form.icId} onValueChange={(icId) => set({ icId })}>
                    <SelectTrigger id="declare-ic" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ME}>{form.severity && !isMajor(form.severity) ? "Nobody yet" : "Me"}</SelectItem>
                      {options?.users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              </CollapsibleContent>
            </Collapsible>
            {form.severity && paged && (
              <p className="text-muted-foreground text-sm" aria-live="polite">
                {!isMajor(form.severity) ? `${form.severity} does not page anyone.`
                  : paged.pages ? `This pages ${paged.pages}${alert ? ", unless the alert already did" : ""}.`
                  : `Nobody is on call for ${paged.name} at level 1. The escalation policy continues from there.`}
              </p>
            )}
          </>
        )}
      </FormDialog>
    </>
  );
}
