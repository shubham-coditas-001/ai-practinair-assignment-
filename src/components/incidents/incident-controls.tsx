"use client";

import type { IncidentSeverity, IncidentStatus } from "@prisma/client";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { changeSeverity, changeStatus, setMitigated, updateIncident } from "@/app/(app)/incidents/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isBackward, isMajor, TRANSITIONS } from "@/server/incidents/rules";
import { Field, FormDialog } from "./form-dialog";
import { SeverityCards } from "./severity-cards";

type Props = {
  incident: {
    id: string; version: number; status: IncidentStatus; severity: IncidentSeverity; title: string; description: string;
    customerImpact: string; warRoomUrl: string; startedAt: string; mitigated: boolean;
  };
  canCommand: boolean;
  canRevert: boolean;
  missingIc: boolean;
  tasks: { id: string; title: string }[];
  postmortemDue: string | null;
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function IncidentControls({ incident, canCommand, canRevert, missingIc, tasks, postmortemDue }: Props) {
  const [dialog, setDialog] = useState<"move" | "resolve" | "severity" | "edit" | null>(null);
  const [to, setTo] = useState<IncidentStatus>("investigating");
  const [reason, setReason] = useState("");
  const [summary, setSummary] = useState("");
  const [followUps, setFollowUps] = useState<string[]>([]);
  const [severity, setSeverity] = useState<IncidentSeverity | null>(null);
  const [original, setOriginal] = useState({ title: "", description: "", customerImpact: "", warRoomUrl: "" });
  const [edit, setEdit] = useState({ ...original, startedAt: "" });
  const [pending, start] = useTransition();
  const base = { incidentId: incident.id, version: incident.version };
  const moves = TRANSITIONS[incident.status].filter((s) => (isBackward(incident.status, s) ? canRevert : canCommand));
  const resolved = incident.status === "resolved";
  const close = (o: boolean) => !o && setDialog(null);

  const run = (p: () => ReturnType<typeof changeStatus>, done: string) =>
    start(async () => {
      const r = await p();
      if (r.ok) toast.success(done);
      else toast.error(r.message);
    });
  const move = (s: IncidentStatus) => {
    setReason("");
    if (s === "resolved") return setDialog("resolve");
    if (!isBackward(incident.status, s)) return run(() => changeStatus({ ...base, to: s }), `Status is now ${s}`);
    setTo(s);
    setDialog("move");
  };
  const openEdit = () => {
    const { title, description, customerImpact, warRoomUrl } = incident;
    setOriginal({ title, description, customerImpact, warRoomUrl });
    setEdit({ title, description, customerImpact, warRoomUrl, startedAt: "" });
    setDialog("edit");
  };
  // Send only what this person changed, so a save after a conflict cannot undo someone else's edit.
  const changed = (k: keyof typeof original) => (edit[k] === original[k] ? undefined : edit[k]);

  return (
    <div className="flex flex-wrap gap-2">
      {moves.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" disabled={pending}>{resolved ? "Reopen" : "Change status"} <ChevronDown aria-hidden /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {moves.map((s) => (
              <DropdownMenuItem key={s} onSelect={() => move(s)}>
                {resolved ? "Reopen as investigating…" : s === "resolved" ? "Resolve…" : isBackward(incident.status, s) ? `Back to ${s}…` : cap(s)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" disabled={pending}><MoreHorizontal aria-hidden /> More</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canCommand && !resolved && (
            <DropdownMenuItem onSelect={() => { setReason(""); setSeverity(null); setDialog("severity"); }}>Change severity…</DropdownMenuItem>
          )}
          {canCommand && !resolved && (
            <DropdownMenuItem
              onSelect={() => run(() => setMitigated({ ...base, mitigated: !incident.mitigated }), incident.mitigated ? "Mitigation withdrawn" : "Marked as mitigated")}
            >
              {incident.mitigated ? "Withdraw mitigation" : "Mark as mitigated"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={openEdit}>Edit details…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <FormDialog
        open={dialog === "move"} onOpenChange={close} title={resolved ? "Reopen incident" : `Move back to ${to}`}
        submitLabel={resolved ? "Reopen" : "Move back"} success={`Status is now ${to}`} submit={() => changeStatus({ ...base, to, reason })}
      >
        {(errors) => (
          <Field label="Reason" htmlFor="move-reason" error={errors.reason}>
            <Textarea id="move-reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </FormDialog>

      <FormDialog
        open={dialog === "resolve"} onOpenChange={close} title="Resolve incident" submitLabel="Resolve" success="Incident resolved"
        description={postmortemDue ? `A postmortem will be created, due ${postmortemDue}.` : undefined}
        submit={() => changeStatus({ ...base, to: "resolved", summary, followUpTaskIds: followUps.filter((id) => tasks.some((t) => t.id === id)) })}
      >
        {(errors) => (
          <>
            {missingIc && <Alert variant="destructive"><AlertDescription>Assign an Incident Commander before resolving.</AlertDescription></Alert>}
            <Field label="Resolution summary" htmlFor="resolve-summary" error={errors.summary} hint="What fixed it, in one or two sentences.">
              <Textarea id="resolve-summary" required value={summary} onChange={(e) => setSummary(e.target.value)} />
            </Field>
            {tasks.length > 0 && (
              <fieldset className="space-y-2 rounded-md border p-3">
                <legend className="px-1 text-sm font-medium">{tasks.length} open {tasks.length === 1 ? "task" : "tasks"}</legend>
                <p className="text-muted-foreground text-sm">You can still resolve. Tick the ones to keep as follow-ups, due in two weeks.</p>
                {tasks.map((t) => (
                  <Label key={t.id} className="font-normal">
                    <Checkbox
                      checked={followUps.includes(t.id)}
                      onCheckedChange={(on) => setFollowUps(on ? [...followUps, t.id] : followUps.filter((x) => x !== t.id))}
                    />
                    {t.title}
                  </Label>
                ))}
              </fieldset>
            )}
          </>
        )}
      </FormDialog>

      <FormDialog
        open={dialog === "severity"} onOpenChange={close} title="Change severity" success="Severity changed"
        submitLabel={severity ? `Change to ${severity}` : "Change severity"}
        submit={async () =>
          severity ? changeSeverity({ ...base, to: severity, reason }) : { ok: false, code: "invalid_payload", message: "Choose a severity." }
        }
      >
        {(errors) => (
          <>
            <Field label={`New severity (now ${incident.severity})`} error={errors.to}>
              <SeverityCards value={severity} onChange={setSeverity} exclude={incident.severity} />
            </Field>
            <Field label="Reason" htmlFor="severity-reason" error={errors.reason}>
              <Textarea id="severity-reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            {severity && isMajor(severity) && !isMajor(incident.severity) && (
              <p className="text-muted-foreground text-sm">
                This pages the on-call person if nobody has acknowledged yet. If there is no Incident Commander, you become it.
              </p>
            )}
          </>
        )}
      </FormDialog>

      <FormDialog
        open={dialog === "edit"} onOpenChange={close} title="Edit details" submitLabel="Save" success="Details saved"
        submit={() =>
          updateIncident({
            ...base, title: changed("title"), description: changed("description"), customerImpact: changed("customerImpact"),
            warRoomUrl: changed("warRoomUrl"), startedAt: edit.startedAt ? new Date(edit.startedAt) : undefined,
          })
        }
      >
        {(errors) => (
          <>
            <Field label="Title" htmlFor="edit-title" error={errors.title}>
              <Input id="edit-title" required maxLength={200} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            </Field>
            <Field label="Customer impact" htmlFor="edit-impact" error={errors.customerImpact}>
              <Textarea id="edit-impact" value={edit.customerImpact} onChange={(e) => setEdit({ ...edit, customerImpact: e.target.value })} />
            </Field>
            <Field label="Description" htmlFor="edit-description" error={errors.description}>
              <Textarea id="edit-description" value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
            </Field>
            <Field label="War room link" htmlFor="edit-room" error={errors.warRoomUrl}>
              <Input id="edit-room" value={edit.warRoomUrl} onChange={(e) => setEdit({ ...edit, warRoomUrl: e.target.value })} />
            </Field>
            {canCommand && (
              <Field
                label="Earlier start time" htmlFor="edit-start" error={errors.startedAt}
                hint={`Now ${incident.startedAt}. It can only move earlier. Uses this device's time zone.`}
              >
                <Input id="edit-start" type="datetime-local" value={edit.startedAt} onChange={(e) => setEdit({ ...edit, startedAt: e.target.value })} />
              </Field>
            )}
          </>
        )}
      </FormDialog>
    </div>
  );
}
