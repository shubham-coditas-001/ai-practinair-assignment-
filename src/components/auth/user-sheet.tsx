"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { createUserAction, updateUserAction } from "@/app/(app)/admin/users/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { AdminUser } from "@/server/auth/users";
import { Field, FieldFrame, PasswordField } from "./fields";
import { TimezoneSelect } from "./timezone-select";

export type TeamOption = { id: string; name: string };

export function AddUserButton({ teams }: { teams: TeamOption[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild><Button>Add user</Button></SheetTrigger>
      <UserSheetContent teams={teams} onDone={() => setOpen(false)} />
    </Sheet>
  );
}

/** The content unmounts when closed, so each opening starts with fresh values. */
export function UserSheetContent({ user, teams, onDone }: { user?: AdminUser; teams: TeamOption[]; onDone: () => void }) {
  return (
    <SheetContent className="w-full overflow-y-auto sm:max-w-md">
      <SheetHeader>
        <SheetTitle>{user ? `Edit ${user.name}` : "Add user"}</SheetTitle>
        <SheetDescription>
          {user ? "Changes apply at their next request." : "They must change the initial password when they first sign in."}
        </SheetDescription>
      </SheetHeader>
      <UserForm user={user} teams={teams} onDone={onDone} />
    </SheetContent>
  );
}

function UserForm({ user, teams, onDone }: { user?: AdminUser; teams: TeamOption[]; onDone: () => void }) {
  const ids = useId();
  const [v, setV] = useState({
    name: user?.name ?? "", email: user?.email ?? "", role: user?.role ?? "RESPONDER", phone: user?.phone ?? "",
    timezone: user?.timezone ?? "UTC", teamIds: user?.teams.map((t) => t.id) ?? [], password: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = user ? await updateUserAction({ ...v, id: user.id }) : await createUserAction(v);
      setErrors(r.ok ? {} : (r.fields ?? {}));
      if (r.ok) {
        toast.success(user ? "User saved" : "User added");
        onDone();
      } else if (!r.fields) toast.error(r.message);
    });
  };
  return (
    <form onSubmit={submit} className="contents">
      <div className="grid gap-4 px-4">
        <Field label="Name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={errors.name} required />
        <Field label="Email" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} error={errors.email} autoComplete="off" required />
        <FieldFrame id={`${ids}-role`} label="Role" error={errors.role}>
          <Select value={v.role} onValueChange={(role) => setV({ ...v, role: role as AdminUser["role"] })}>
            <SelectTrigger id={`${ids}-role`} className="w-full" aria-invalid={!!errors.role}><SelectValue /></SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="ADMIN">Admin: manages users and settings</SelectItem>
              <SelectItem value="RESPONDER">Responder: handles incidents</SelectItem>
              <SelectItem value="VIEWER">Viewer: reads and reports issues</SelectItem>
            </SelectContent>
          </Select>
        </FieldFrame>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Teams</legend>
          {teams.length === 0 && <p className="text-muted-foreground text-sm">No teams yet. You can add them later.</p>}
          <div className="grid max-h-44 gap-2 overflow-y-auto">
            {teams.map((t) => (
              <div key={t.id} className="flex items-center gap-2">
                <Checkbox
                  id={`${ids}-${t.id}`} checked={v.teamIds.includes(t.id)}
                  onCheckedChange={(on) => setV({ ...v, teamIds: on ? [...v.teamIds, t.id] : v.teamIds.filter((x) => x !== t.id) })}
                />
                <Label htmlFor={`${ids}-${t.id}`} className="font-normal">{t.name}</Label>
              </div>
            ))}
          </div>
          {errors.teamIds && <p role="alert" className="text-destructive text-sm">{errors.teamIds}</p>}
        </fieldset>
        <Field label="Phone" type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} error={errors.phone} autoComplete="off" />
        <FieldFrame id={`${ids}-tz`} label="Timezone" error={errors.timezone}>
          <TimezoneSelect id={`${ids}-tz`} value={v.timezone} onChange={(timezone) => setV({ ...v, timezone })} invalid={!!errors.timezone} />
        </FieldFrame>
        {!user && (
          <PasswordField
            label="Initial password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })}
            hint="At least 12 characters. Share it with them privately." error={errors.password} autoComplete="new-password" required
          />
        )}
      </div>
      <SheetFooter><Button type="submit" disabled={pending}>{pending ? "Saving…" : user ? "Save changes" : "Add user"}</Button></SheetFooter>
    </form>
  );
}
