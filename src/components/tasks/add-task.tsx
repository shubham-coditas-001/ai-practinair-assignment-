"use client";

import { Plus } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createTaskAction } from "./actions";
import type { UserOption } from "./types";

/** Type a title and press Enter. Follow-ups also need a due date, taken as the end of that day. */
export function AddTask({ incidentId, users, meId, followUp = false }: { incidentId: string; users: UserOption[]; meId: string; followUp?: boolean }) {
  const uid = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [ownerId, setOwnerId] = useState(meId);
  const [due, setDue] = useState("");
  const [link, setLink] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setErrors({ title: "Enter a title." });
    if (followUp && !due) return setErrors({ dueAt: "Pick a due date." });
    setErrors({});
    start(async () => {
      const r = await createTaskAction({
        incidentId, title, ownerId, isFollowUp: followUp, externalUrl: link.trim(),
        dueAt: due ? new Date(followUp ? `${due}T23:59:59` : due).toISOString() : undefined,
      });
      if (!r.ok) {
        setErrors(r.fields ?? {});
        toast.error(r.message);
        return;
      }
      setTitle("");
      setDue("");
      setLink("");
      setOwnerId(meId);
      toast.success(followUp ? "Follow-up added" : "Task added");
      titleRef.current?.focus();
    });
  }
  const field = (name: string) => ({ id: `${uid}-${name}`, "aria-invalid": !!errors[name], "aria-describedby": errors[name] ? `${uid}-${name}-error` : undefined });
  const error = (name: string) => errors[name] && <p id={`${uid}-${name}-error`} className="text-destructive text-xs">{errors[name]}</p>;

  return (
    <form onSubmit={submit} className="flex flex-wrap items-start gap-2" noValidate>
      <div className="min-w-56 flex-1 space-y-1">
        <Label htmlFor={`${uid}-title`}>{followUp ? "New follow-up" : "New task"}</Label>
        <Input ref={titleRef} {...field("title")} value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} placeholder={followUp ? "What will prevent a repeat?" : "Type an action and press Enter"} />
        {error("title")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${uid}-ownerId`}>Owner</Label>
        <Select value={ownerId} onValueChange={setOwnerId}>
          <SelectTrigger {...field("ownerId")} className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>{users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}</SelectContent>
        </Select>
        {error("ownerId")}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${uid}-dueAt`}>{followUp ? "Due date" : "Due (optional)"}</Label>
        <Input {...field("dueAt")} type={followUp ? "date" : "datetime-local"} value={due} onChange={(e) => setDue(e.target.value)} />
        {error("dueAt")}
      </div>
      {followUp && (
        <div className="space-y-1">
          <Label htmlFor={`${uid}-externalUrl`}>Ticket link (optional)</Label>
          <Input {...field("externalUrl")} type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
          {error("externalUrl")}
        </div>
      )}
      <Button type="submit" disabled={pending} className="mt-5"><Plus aria-hidden /> {pending ? "Adding…" : "Add"}</Button>
    </form>
  );
}
