"use client";

import { Megaphone } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { reportIssueAction } from "./actions";
import { Field } from "./field";

const LEVELS = [
  { value: "critical", label: "Completely down" },
  { value: "high", label: "Partly broken" },
  { value: "warning", label: "Minor or slow" },
];

export function ReportIssueDialog({ services }: { services: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "");
    start(async () => {
      const r = await reportIssueAction({ title: text("title"), serviceId: text("serviceId"), severity: text("severity"), description: text("description") });
      if (!r.ok) return setErrors(r.fields ?? { _: r.message });
      setOpen(false);
      toast.success(r.data.deduplicated ? "Already reported. We added your report to it." : "Issue reported. The right people will see it.");
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); setErrors({}); }}>
      <DialogTrigger asChild><Button size="sm" variant="outline"><Megaphone aria-hidden /> Report an issue</Button></DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>Report an issue</DialogTitle>
            <DialogDescription>Tell the team what you see. They are notified based on how bad it is.</DialogDescription>
          </DialogHeader>
          <Field id="report-title" label="What is wrong?" error={errors.title}>
            <Input id="report-title" name="title" maxLength={300} placeholder="Customers cannot log in" aria-invalid={!!errors.title} aria-describedby="report-title-error" />
          </Field>
          <Field id="report-service" label="Service" error={errors.serviceId}>
            <Select name="serviceId">
              <SelectTrigger id="report-service" className="w-full" aria-invalid={!!errors.serviceId} aria-describedby="report-service-error"><SelectValue placeholder="Choose a service" /></SelectTrigger>
              <SelectContent>{services.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">How bad is it?</legend>
            <RadioGroup name="severity" aria-label="How bad is it?">
              {LEVELS.map((l) => (
                <div key={l.value} className="flex items-center gap-2">
                  <RadioGroupItem id={`report-${l.value}`} value={l.value} />
                  <Label htmlFor={`report-${l.value}`} className="font-normal">{l.label}</Label>
                </div>
              ))}
            </RadioGroup>
            {errors.severity && <p role="alert" className="text-destructive text-sm">{errors.severity}</p>}
          </fieldset>
          <Field id="report-details" label="Details (optional)" error={errors.description}>
            <Textarea id="report-details" name="description" maxLength={5000} rows={4} />
          </Field>
          {errors._ && <p role="alert" className="text-destructive text-sm">{errors._}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Report issue"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
