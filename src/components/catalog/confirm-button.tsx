"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { archiveServiceAction, deleteTeamAction } from "./actions";

function ConfirmButton({ label, title, description, run, done, next }: {
  label: string; title: string; description: string; done: string; next?: string; run: () => Promise<{ ok: true } | { ok: false; message: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const confirm = () =>
    start(async () => {
      const r = await run();
      if (!r.ok) return setError(r.message);
      toast.success(done);
      setOpen(false);
      if (next) router.push(next);
    });
  return (
    <AlertDialog open={open} onOpenChange={(o) => { setOpen(o); setError(""); }}>
      <AlertDialogTrigger asChild><Button variant="outline">{label}</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={pending} onClick={confirm}>{pending ? "Working…" : label}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ArchiveServiceButton({ id, name, archived }: { id: string; name: string; archived: boolean }) {
  return archived ? (
    <ConfirmButton label="Restore service" title={`Restore ${name}?`} description="Its alerts are accepted again and it returns to the lists." done="Service restored" run={() => archiveServiceAction({ id, archived: false })} />
  ) : (
    <ConfirmButton label="Archive service" title={`Archive ${name}?`} description="Its alerts will be rejected and it leaves the lists. Past incidents stay. You can restore it later." done="Service archived" run={() => archiveServiceAction({ id })} />
  );
}

export function DeleteTeamButton({ id, name }: { id: string; name: string }) {
  return <ConfirmButton label="Delete team" title={`Delete ${name}?`} description="This cannot be undone. A team that owns services or schedules cannot be deleted." done="Team deleted" next="/teams" run={() => deleteTeamAction({ id })} />;
}
