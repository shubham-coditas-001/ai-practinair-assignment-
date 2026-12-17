"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { deactivationImpactAction, resetPasswordAction, setUserActiveAction } from "@/app/(app)/admin/users/actions";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet } from "@/components/ui/sheet";
import type { AdminUser, DeactivationImpact } from "@/server/auth/users";
import { PasswordField } from "./fields";
import { UserSheetContent, type TeamOption } from "./user-sheet";

export function UserRowMenu({ user, teams }: { user: AdminUser; teams: TeamOption[] }) {
  const [view, setView] = useState<"edit" | "password" | "deactivate" | null>(null);
  const [pending, start] = useTransition();
  const close = () => setView(null);
  const activate = () =>
    start(async () => {
      const r = await setUserActiveAction({ id: user.id, active: true });
      if (r.ok) toast.success(`${user.name} is active again`);
      else toast.error(r.message);
    });
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.name}`} disabled={pending}><MoreHorizontal /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setView("edit")}>Edit</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setView("password")}>Set new password</DropdownMenuItem>
          <DropdownMenuItem asChild><Link href={`/admin/audit?type=user&entity=${user.id}`}>View history</Link></DropdownMenuItem>
          {user.active ? (
            <DropdownMenuItem variant="destructive" onSelect={() => setView("deactivate")}>Deactivate</DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={activate}>Activate</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Sheet open={view === "edit"} onOpenChange={(o) => !o && close()}>
        <UserSheetContent user={user} teams={teams} onDone={close} />
      </Sheet>
      <Dialog open={view === "password"} onOpenChange={(o) => !o && close()}>
        <DialogContent><PasswordReset user={user} onDone={close} /></DialogContent>
      </Dialog>
      <AlertDialog open={view === "deactivate"} onOpenChange={(o) => !o && close()}>
        <AlertDialogContent><Deactivate user={user} onDone={close} /></AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function PasswordReset({ user, onDone }: { user: AdminUser; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await resetPasswordAction({ id: user.id, password });
          if (r.ok) {
            toast.success("Password set");
            onDone();
          } else setError(r.fields?.password ?? r.message);
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>Set a new password for {user.name}</DialogTitle>
        <DialogDescription>They must change it before they can continue.</DialogDescription>
      </DialogHeader>
      <PasswordField
        label="New password" value={password} onChange={(e) => setPassword(e.target.value)}
        hint="At least 12 characters. Share it with them privately." error={error} autoComplete="new-password" required
      />
      <DialogFooter><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Set password"}</Button></DialogFooter>
    </form>
  );
}

function Deactivate({ user, onDone }: { user: AdminUser; onDone: () => void }) {
  const [impact, setImpact] = useState<DeactivationImpact | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  useEffect(() => {
    let live = true;
    void deactivationImpactAction({ id: user.id }).then((r) => {
      if (!live) return;
      if (r.ok) setImpact(r.data);
      else setError(r.message);
    });
    return () => { live = false; };
  }, [user.id]);
  const gaps = impact
    ? [
        { label: "On-call schedules left with a gap", items: impact.schedules },
        { label: "Escalation policies that page them directly", items: impact.policies },
        { label: "Open incidents where they hold a role", items: impact.incidents.map((n) => `INC-${n}`) },
      ].filter((g) => g.items.length > 0)
    : [];
  const confirm = () =>
    start(async () => {
      const r = await setUserActiveAction({ id: user.id, active: false });
      if (r.ok) {
        toast.success(`${user.name} is deactivated`);
        onDone();
      } else setError(r.message);
    });
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Deactivate {user.name}?</AlertDialogTitle>
        <AlertDialogDescription>They lose access at once and receive no more notifications. Their history stays.</AlertDialogDescription>
      </AlertDialogHeader>
      <div className="space-y-3 text-sm" aria-live="polite">
        {!impact && !error && <p className="text-muted-foreground">Checking schedules…</p>}
        {impact && gaps.length === 0 && <p>They are not on any schedule, escalation policy or open incident.</p>}
        {gaps.map((g) => (
          <div key={g.label}>
            <p className="font-medium">{g.label}</p>
            <ul className="list-disc pl-5">{g.items.map((i) => <li key={i}>{i}</li>)}</ul>
          </div>
        ))}
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </div>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <Button variant="destructive" disabled={pending || !impact} onClick={confirm}>{pending ? "Deactivating…" : "Deactivate"}</Button>
      </AlertDialogFooter>
    </>
  );
}
