"use client";

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useState } from "react";
import { deletePolicyAction, savePolicyAction } from "@/app/(app)/admin/escalation/actions";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, move, type Person, Picker, useSave } from "./schedule-forms";

type Level = { targetType: "schedule" | "user"; targetId: string; timeoutMin: string };
type Policy = { id?: string; name: string; levels: Level[] };
const NEW: Level = { targetType: "schedule", targetId: "", timeoutMin: "5" };

export function PolicyForm({ policy, schedules, people }: { policy?: Policy; schedules: Person[]; people: Person[] }) {
  const initial = policy ?? { name: "", levels: [NEW] };
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<Policy>(initial);
  const { pending, errors, save } = useSave(() => setOpen(false));
  const levels = (next: Level[]) => setV({ ...v, levels: next });
  const patch = (i: number, o: Partial<Level>) => levels(v.levels.map((l, n) => (n === i ? { ...l, ...o } : l)));
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setV(initial); }}>
      <DialogTrigger asChild><Button size="sm" variant={policy ? "outline" : "default"}>{policy ? "Edit" : "New policy"}</Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{policy ? "Edit policy" : "New policy"}</DialogTitle><DialogDescription>The last level repeats up to 3 times, then Admins are notified.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(() => savePolicyAction({ id: policy?.id, ...v }), "Policy saved."); }}>
          <Field label="Name" error={errors.name}>{(id) => <Input id={id} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}</Field>
          <ol className="space-y-3">
            {v.levels.map((l, i) => (
              <li key={i} className="space-y-3 rounded-md border p-3">
                <div className="flex items-center">
                  <span className="flex-1 font-medium">Level {i + 1}</span>
                  <Button type="button" size="icon" variant="ghost" aria-label={`Move level ${i + 1} up`} disabled={i === 0} onClick={() => levels(move(v.levels, i, i - 1))}><ArrowUp /></Button>
                  <Button type="button" size="icon" variant="ghost" aria-label={`Move level ${i + 1} down`} disabled={i === v.levels.length - 1} onClick={() => levels(move(v.levels, i, i + 1))}><ArrowDown /></Button>
                  <Button type="button" size="icon" variant="ghost" aria-label={`Remove level ${i + 1}`} disabled={v.levels.length === 1} onClick={() => levels(v.levels.filter((_, n) => n !== i))}><X /></Button>
                </div>
                <Field label="Page">
                  {(id) => <Picker id={id} value={l.targetType} placeholder="" options={[{ id: "schedule", name: "Whoever is on call" }, { id: "user", name: "A specific person" }]} onChange={(t) => patch(i, { targetType: t as Level["targetType"], targetId: "" })} />}
                </Field>
                <Field label={l.targetType === "user" ? "Person" : "Schedule"} error={errors[`levels.${i}.targetId`]}>
                  {(id) => <Picker key={l.targetType} id={id} value={l.targetId} placeholder="Choose" options={l.targetType === "user" ? people : schedules} onChange={(targetId) => patch(i, { targetId })} />}
                </Field>
                <Field label="Minutes to wait" error={errors[`levels.${i}.timeoutMin`]}>
                  {(id) => <Input id={id} type="number" min={1} value={l.timeoutMin} onChange={(e) => patch(i, { timeoutMin: e.target.value })} />}
                </Field>
              </li>
            ))}
          </ol>
          <Button type="button" variant="outline" size="sm" disabled={v.levels.length >= 10} onClick={() => levels([...v.levels, NEW])}><Plus /> Add level</Button>
          <DialogFooter><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save policy"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeletePolicy({ id, name }: { id: string; name: string }) {
  const { pending, save } = useSave(() => {});
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button size="sm" variant="ghost" disabled={pending}>Delete</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Delete {name}?</AlertDialogTitle><AlertDialogDescription>This cannot be undone.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => save(() => deletePolicyAction({ id }), "Policy deleted.")}>Delete</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
