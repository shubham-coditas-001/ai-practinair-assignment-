"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createTeamAction, updateTeamAction } from "./actions";
import { Field, PickMany } from "./fields";

export function TeamFormButton({ team, people }: { team?: { id: string; name: string; memberIds: string[] }; people: { id: string; name: string; email: string }[] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  function onOpenChange(next: boolean) {
    setOpen(next);
    setName(team?.name ?? "");
    setMemberIds(team?.memberIds ?? []);
    setErrors({});
    setMessage("");
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = team ? await updateTeamAction({ id: team.id, name, memberIds }) : await createTeamAction({ name, memberIds });
      if (!r.ok) {
        setErrors(r.fields ?? {});
        setMessage(r.message);
        return;
      }
      toast.success(team ? "Team saved" : "Team added");
      setOpen(false);
      if (!team) router.push(`/teams/${r.data.id}`);
    });
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild><Button variant={team ? "outline" : "default"}>{team ? "Edit team" : "Add team"}</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{team ? `Edit ${team.name}` : "Add team"}</DialogTitle>
          <DialogDescription>Teams own services and share an on-call rotation.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          {message && <p role="alert" className="text-destructive text-sm">{message}</p>}
          <Field id="team-name" label="Name" error={errors.name}>
            <Input id="team-name" value={name} maxLength={80} aria-invalid={!!errors.name} aria-describedby={errors.name ? "team-name-note" : undefined} onChange={(e) => setName(e.target.value)} />
          </Field>
          <PickMany id="team-memberIds" label="Members" empty="No members" value={memberIds} onChange={setMemberIds} error={errors.memberIds} options={people.map((p) => ({ id: p.id, name: p.name, hint: p.email }))} />
          <DialogFooter><Button type="submit" disabled={pending}>{pending ? "Saving…" : team ? "Save team" : "Add team"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
