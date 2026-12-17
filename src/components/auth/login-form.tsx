"use client";

import { CircleAlert } from "lucide-react";
import { useActionState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { forcedPasswordAction, signInAction } from "./actions";
import { Field, PasswordField } from "./fields";

function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return <Alert variant="destructive" role="alert"><CircleAlert /><AlertDescription>{message}</AlertDescription></Alert>;
}

export function LoginForm({ callbackUrl }: { callbackUrl: string }) {
  const [state, action, pending] = useActionState(signInAction, null);
  return (
    <form action={action} className="grid gap-4">
      <FormError message={state?.message} />
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <Field key={state?.email} label="Email" name="email" type="email" autoComplete="username" defaultValue={state?.email} required autoFocus />
      <PasswordField label="Password" name="password" autoComplete="current-password" required />
      <Button type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}

export function ForcedPasswordForm({ callbackUrl, email }: { callbackUrl: string; email: string }) {
  const [state, action, pending] = useActionState(forcedPasswordAction, null);
  return (
    <form action={action} className="grid gap-4">
      <FormError message={state?.message} />
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      {/* Lets password managers save the new password for the right account. */}
      <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
      <PasswordField label="Current password" name="current" autoComplete="current-password" error={state?.fields?.current} required autoFocus />
      <PasswordField label="New password" name="password" autoComplete="new-password" hint="At least 12 characters." error={state?.fields?.password} required />
      <PasswordField label="Repeat new password" name="confirm" autoComplete="new-password" error={state?.fields?.confirm} required />
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Change password"}</Button>
    </form>
  );
}
