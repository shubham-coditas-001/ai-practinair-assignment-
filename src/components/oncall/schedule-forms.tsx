"use client";

import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { addOverrideAction, removeOverrideAction, saveRotationAction } from "@/app/(app)/oncall/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ActionResult } from "@/lib/action";

export type Person = { id: string; name: string };
type Errors = Record<string, string>;

export function Field({ label, error, children }: { label: string; error?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label>{children(id)}{error && <p role="alert" className="text-destructive text-sm">{error}</p>}</div>;
}
export function Picker({ id, value, onChange, options, placeholder }: { id: string; value: string; onChange: (v: string) => void; options: Person[]; placeholder: string }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full"><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
    </Select>
  );
}
export function move<T>(list: T[], from: number, to: number): T[] {
  const out = [...list];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}
/** Runs a save, shows field errors, and closes on success. */
export function useSave(onDone: () => void) {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Errors>({});
  const save = (run: () => Promise<ActionResult<unknown>>, message: string) =>
    start(async () => {
      const r = await run();
      if (r.ok) {
        setErrors({});
        toast.success(message);
        onDone();
      } else {
        setErrors(r.fields ?? {});
        if (!r.fields) toast.error(r.message);
      }
    });
  return { pending, errors, save };
}

/** Wall-clock date n weeks later. Local handover time never changes, so no timezone maths is needed. */
function plusWeeks(local: string, n: number) {
  const d = new Date(`${local}:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() + 7 * n);
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(d);
}

type Rotation = { name: string; timezone: string; startAt: string; userIds: string[] };
export function RotationForm({ teamId, scheduleId, people, initial }: { teamId: string; scheduleId?: string; people: Person[]; initial: Rotation }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const { pending, errors, save } = useSave(() => setOpen(false));
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "Inactive user";
  const users = (userIds: string[]) => setV({ ...v, userIds });
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setV(initial); }}>
      <DialogTrigger asChild><Button size="sm" variant={scheduleId ? "outline" : "default"}>{scheduleId ? "Edit rotation" : "Add rotation"}</Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{scheduleId ? "Edit rotation" : "Add rotation"}</DialogTitle><DialogDescription>Each person is on call for one week, in this order.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(() => saveRotationAction({ teamId, scheduleId, ...v }), "Rotation saved."); }}>
          <Field label="Name" error={errors.name}>{(id) => <Input id={id} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}</Field>
          <Field label="Timezone" error={errors.timezone}>{(id) => <Input id={id} value={v.timezone} onChange={(e) => setV({ ...v, timezone: e.target.value })} placeholder="Europe/London" />}</Field>
          <Field label="First handover (local time)" error={errors.startAt}>{(id) => <Input id={id} type="datetime-local" value={v.startAt} onChange={(e) => setV({ ...v, startAt: e.target.value })} />}</Field>
          <Field label="Add a person" error={errors.userIds}>{(id) => <Picker id={id} value="" placeholder="Choose a person" options={people.filter((p) => !v.userIds.includes(p.id))} onChange={(u) => u && users([...v.userIds, u])} />}</Field>
          <ol className="space-y-1">
            {v.userIds.map((u, i) => (
              <li key={u} className="flex items-center gap-1 text-sm">
                <span className="flex-1">{i + 1}. {name(u)}</span>
                <Button type="button" size="icon" variant="ghost" aria-label={`Move ${name(u)} up`} disabled={i === 0} onClick={() => users(move(v.userIds, i, i - 1))}><ArrowUp /></Button>
                <Button type="button" size="icon" variant="ghost" aria-label={`Move ${name(u)} down`} disabled={i === v.userIds.length - 1} onClick={() => users(move(v.userIds, i, i + 1))}><ArrowDown /></Button>
                <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${name(u)}`} onClick={() => users(v.userIds.filter((x) => x !== u))}><X /></Button>
              </li>
            ))}
          </ol>
          {v.userIds.length > 0 && v.startAt && (
            <div className="bg-muted rounded-md p-3 text-sm">
              <p className="font-medium">First four handovers</p>
              <ul>{[0, 1, 2, 3].map((n) => <li key={n}>{plusWeeks(v.startAt, n)}: {name(v.userIds[n % v.userIds.length])}</li>)}</ul>
            </div>
          )}
          <DialogFooter><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save rotation"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const EMPTY = { userId: "", startsAt: "", endsAt: "" };
export function OverrideForm({ scheduleId, timezone, people }: { scheduleId: string; timezone: string; people: Person[] }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(EMPTY);
  const { pending, errors, save } = useSave(() => { setOpen(false); setV(EMPTY); });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="outline">Add override</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Add override</DialogTitle><DialogDescription>This person replaces the rotation for the period. Times are in {timezone}.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(() => addOverrideAction({ scheduleId, ...v }), "Override added."); }}>
          <Field label="Person" error={errors.userId && "Choose an active Responder or Admin."}>{(id) => <Picker id={id} value={v.userId} placeholder="Choose a person" options={people} onChange={(userId) => setV({ ...v, userId })} />}</Field>
          <Field label="From" error={errors.startsAt}>{(id) => <Input id={id} type="datetime-local" value={v.startsAt} onChange={(e) => setV({ ...v, startsAt: e.target.value })} />}</Field>
          <Field label="Until" error={errors.endsAt}>{(id) => <Input id={id} type="datetime-local" value={v.endsAt} onChange={(e) => setV({ ...v, endsAt: e.target.value })} />}</Field>
          <DialogFooter><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Add override"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RemoveOverride({ id, name }: { id: string; name: string }) {
  const { pending, save } = useSave(() => {});
  return <Button size="sm" variant="ghost" disabled={pending} aria-label={`Remove the override for ${name}`} onClick={() => save(() => removeOverrideAction({ id }), "Override removed.")}>Remove</Button>;
}
