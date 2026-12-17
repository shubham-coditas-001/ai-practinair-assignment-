"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PreferenceChannel, PreferenceRow } from "@/server/auth/preferences";
import { changePasswordAction, setPreferenceAction, updateProfileAction } from "./actions";
import { Field, FieldFrame, PasswordField } from "./fields";
import { TimezoneSelect } from "./timezone-select";

type Errors = Record<string, string>;

export function DetailsForm({ profile }: { profile: { name: string; email: string; phone: string | null; timezone: string } }) {
  const tzId = useId();
  const [v, setV] = useState({ name: profile.name, phone: profile.phone ?? "", timezone: profile.timezone });
  const [errors, setErrors] = useState<Errors>({});
  const [pending, start] = useTransition();
  return (
    <form
      className="grid max-w-md gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateProfileAction(v);
          setErrors(r.ok ? {} : (r.fields ?? {}));
          if (r.ok) toast.success("Profile saved");
          else if (!r.fields) toast.error(r.message);
        });
      }}
    >
      <Field label="Name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={errors.name} autoComplete="name" required />
      <Field label="Email" value={profile.email} hint="Ask an Admin to change your email." readOnly disabled />
      <Field label="Phone" type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} error={errors.phone} autoComplete="tel" />
      <FieldFrame id={tzId} label="Timezone" error={errors.timezone} hint="Times are shown in this timezone.">
        <TimezoneSelect id={tzId} value={v.timezone} onChange={(timezone) => setV({ ...v, timezone })} invalid={!!errors.timezone} />
      </FieldFrame>
      <div><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button></div>
    </form>
  );
}

export function PasswordForm({ email }: { email: string }) {
  const [errors, setErrors] = useState<Errors>({});
  const [pending, start] = useTransition();
  return (
    <form
      className="grid max-w-md gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const input = Object.fromEntries(new FormData(form));
        start(async () => {
          const r = await changePasswordAction(input);
          setErrors(r.ok ? {} : (r.fields ?? {}));
          if (r.ok) {
            form.reset();
            toast.success("Password changed");
          } else if (!r.fields) toast.error(r.message);
        });
      }}
    >
      <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
      <PasswordField label="Current password" name="current" autoComplete="current-password" error={errors.current} required />
      <PasswordField label="New password" name="password" autoComplete="new-password" hint="At least 12 characters." error={errors.password} required />
      <PasswordField label="Repeat new password" name="confirm" autoComplete="new-password" error={errors.confirm} required />
      <div><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Change password"}</Button></div>
    </form>
  );
}

const CHANNELS: { id: PreferenceChannel; label: string }[] = [{ id: "in_app", label: "In-app" }, { id: "email", label: "Email" }];

export function PreferencesGrid({ rows }: { rows: PreferenceRow[] }) {
  return (
    <div className="max-w-2xl space-y-2">
      <p id="pages-note" className="text-muted-foreground text-sm">
        Pages always use every channel, so an emergency cannot be missed. All other notifications can be changed.
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Event</TableHead>
            {CHANNELS.map((c) => <TableHead key={c.id} className="w-24">{c.label}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell className="whitespace-normal">You are paged</TableCell>
            {CHANNELS.map((c) => (
              <TableCell key={c.id}><Switch checked disabled aria-label={`You are paged: ${c.label}`} aria-describedby="pages-note" /></TableCell>
            ))}
          </TableRow>
          {rows.map((r) => (
            <TableRow key={r.event}>
              <TableCell className="whitespace-normal">{r.label}</TableCell>
              {CHANNELS.map((c) => {
                const on = r.channels[c.id];
                return (
                  <TableCell key={c.id}>
                    {on === undefined ? (
                      <span className="text-muted-foreground"><span aria-hidden>–</span><span className="sr-only">Not sent on this channel</span></span>
                    ) : (
                      <PreferenceSwitch event={r.event} channel={c.id} enabled={on} label={`${r.label}: ${c.label}`} />
                    )}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function PreferenceSwitch({ event, channel, enabled, label }: { event: string; channel: PreferenceChannel; enabled: boolean; label: string }) {
  const [on, setOn] = useOptimistic(enabled);
  const [, start] = useTransition();
  return (
    <Switch
      checked={on} aria-label={label}
      onCheckedChange={(next) =>
        start(async () => {
          setOn(next);
          const r = await setPreferenceAction({ event, channel, enabled: next });
          if (r.ok) toast.success("Preference saved");
          else toast.error(r.message);
        })
      }
    />
  );
}
