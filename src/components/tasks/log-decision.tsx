"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { logDecisionAction } from "./actions";

/** Logs a decision, or a replacement when `replaces` is given. */
export function LogDecision({ incidentId, replaces }: { incidentId: string; replaces?: { id: string; decision: string } }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({ decision: "", rationale: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await logDecisionAction({ incidentId, ...values, supersedesId: replaces?.id });
      if (!r.ok) {
        setErrors(r.fields ?? { _: r.message });
        return;
      }
      setOpen(false);
      setErrors({});
      setValues({ decision: "", rationale: "" });
      toast.success("Decision logged");
    });
  }
  const field = (name: "decision" | "rationale", label: string) => (
    <div className="space-y-1">
      <Label htmlFor={`${uid}-${name}`}>{label}</Label>
      <Textarea
        id={`${uid}-${name}`} value={values[name]} onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))}
        aria-invalid={!!errors[name]} aria-describedby={errors[name] ? `${uid}-${name}-error` : undefined}
      />
      {errors[name] && <p id={`${uid}-${name}-error`} className="text-destructive text-xs">{errors[name]}</p>}
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant={replaces ? "ghost" : "outline"}>{replaces ? "Replace" : "Log decision"}</Button></DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>{replaces ? "Replace decision" : "Log decision"}</DialogTitle>
            <DialogDescription>{replaces ? `Replaces: ${replaces.decision}` : "Decisions cannot be edited later. You can replace one with a new decision."}</DialogDescription>
          </DialogHeader>
          {field("decision", "What was decided?")}
          {field("rationale", "Why?")}
          {errors._ && <p role="alert" className="text-destructive">{errors._}</p>}
          <DialogFooter><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Log decision"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
