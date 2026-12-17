"use client";

import { UserPlus, X } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addResponders, assignRole, removeResponder } from "@/app/(app)/incidents/actions";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FormDialog } from "./form-dialog";

type Named = { id: string; name: string };
const NOBODY = "nobody";

function Picker({ id, value, onChange, options, placeholder }: {
  id: string; value: string; onChange: (v: string) => void; options: Named[]; placeholder: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full"><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
    </Select>
  );
}

export function RoleSlot({ incidentId, role, label, holder, users, me, editable, required }: {
  incidentId: string; role: "IC" | "COMMS" | "SCRIBE"; label: string; holder: Named | null; users: Named[]; me: string; editable: boolean; required: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [pending, start] = useTransition();
  const assign = (id: string) => assignRole({ incidentId, role, userId: id === NOBODY ? null : id });
  const take = () =>
    start(async () => {
      const r = await assign(me);
      if (r.ok) toast.success(`You are now ${label}`);
      else toast.error(r.message);
    });
  const missing = required && !holder;
  const options = [...users.filter((u) => u.id !== holder?.id), ...(holder && !required ? [{ id: NOBODY, name: "Nobody" }] : [])];
  return (
    <div className="flex items-center gap-2">
      <span className="text-muted-foreground">{role === "IC" ? "IC" : label}</span>
      {holder && <><UserAvatar name={holder.name} className="size-6" /><span className="font-medium">{holder.name}</span></>}
      {!holder && !editable && <span>–</span>}
      {editable && (
        <Button
          size="xs" variant={holder ? "ghost" : "outline"} className={missing ? "border-sev2 border-2" : undefined}
          onClick={() => { setUserId(""); setOpen(true); }} aria-label={`${holder ? "Change" : "Assign"} ${label}`}
        >
          {holder ? "Change" : missing ? "Assign IC" : "Assign"}
        </Button>
      )}
      {editable && !holder && role === "IC" && <Button size="xs" onClick={take} disabled={pending}>Take IC</Button>}
      <FormDialog
        open={open} onOpenChange={setOpen} title={`${holder ? "Change" : "Assign"} ${label}`} submitLabel={holder ? "Change" : "Assign"} success={`${label} updated`}
        description={role === "IC" && holder ? "The new Incident Commander takes control of this incident." : undefined}
        submit={async () => (userId ? assign(userId) : { ok: false, code: "invalid_payload", message: "Choose a person." })}
      >
        {(errors) => (
          <Field label="Person" htmlFor={`role-${role}`} error={errors.userId}>
            <Picker id={`role-${role}`} value={userId} onChange={setUserId} options={options} placeholder="Choose a person" />
          </Field>
        )}
      </FormDialog>
    </div>
  );
}

export function Responders({ incidentId, people, users, teams, me, canAdd, canRemove }: {
  incidentId: string; people: Named[]; users: Named[]; teams: Named[]; me: string; canAdd: boolean; canRemove: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [pending, start] = useTransition();
  const remove = (p: Named) =>
    start(async () => {
      const r = await removeResponder({ incidentId, userId: p.id });
      if (r.ok) toast.success(`${p.name} removed`);
      else toast.error(r.message);
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-muted-foreground">Responders</span>
      {people.length === 0 && !canAdd && <span>–</span>}
      {people.map((p) => (
        <span key={p.id} className="bg-muted flex items-center gap-1 rounded-full px-2 py-0.5">
          {p.name}
          {(canRemove || (canAdd && p.id === me)) && (
            <Button variant="ghost" size="icon-xs" className="size-4 rounded-full" disabled={pending} onClick={() => remove(p)} aria-label={`Remove ${p.name}`}>
              <X aria-hidden />
            </Button>
          )}
        </span>
      ))}
      {canAdd && <Button size="xs" variant="ghost" onClick={() => setOpen(true)}><UserPlus aria-hidden /> Add</Button>}
      <FormDialog
        open={open} onOpenChange={setOpen} title="Add responders" description="Adding a team pages whoever is on call for it." submitLabel="Add"
        submit={async () =>
          userId || teamId
            ? addResponders({ incidentId, userIds: userId ? [userId] : [], teamIds: teamId ? [teamId] : [] })
            : { ok: false, code: "invalid_payload", message: "Choose a person or a team." }
        }
        onDone={({ teamsWithoutOnCall }) => {
          setUserId("");
          setTeamId("");
          if (teamsWithoutOnCall.length) toast.warning(`Nobody is on call for ${teamsWithoutOnCall.join(", ")}, so nobody there was paged.`);
          else toast.success("Responders added");
        }}
      >
        {(errors) => (
          <>
            <Field label="Person" htmlFor="add-person" error={errors.userId}>
              <Picker id="add-person" value={userId} onChange={setUserId} options={users} placeholder="Choose a person" />
            </Field>
            <Field label="Team to page" htmlFor="add-team">
              <Picker id="add-team" value={teamId} onChange={setTeamId} options={teams} placeholder="Choose a team" />
            </Field>
          </>
        )}
      </FormDialog>
    </div>
  );
}
