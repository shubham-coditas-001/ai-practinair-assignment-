"use client";

import { Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type FieldProps = Omit<React.ComponentProps<typeof Input>, "id"> & { label: string; error?: string; hint?: string };

/** An input with its label, hint and error, linked for screen readers. */
export function Field({ label, error, hint, ...props }: FieldProps) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} error={error} hint={hint}>
      <Input id={id} aria-invalid={!!error} aria-describedby={error || hint ? `${id}-note` : undefined} {...props} />
    </FieldFrame>
  );
}

export function FieldFrame({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-note`} role="alert" className="text-destructive text-sm">{error}</p>
      ) : (
        hint && <p id={`${id}-note`} className="text-muted-foreground text-sm">{hint}</p>
      )}
    </div>
  );
}

export function PasswordField({ label, error, hint, ...props }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <FieldFrame id={id} label={label} error={error} hint={hint}>
      <div className="relative">
        <Input
          id={id} type={shown ? "text" : "password"} className="pr-10"
          aria-invalid={!!error} aria-describedby={error || hint ? `${id}-note` : undefined} {...props}
        />
        <Button
          type="button" variant="ghost" size="icon-sm" className="absolute top-1/2 right-0.5 -translate-y-1/2"
          aria-label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}
        >
          {shown ? <EyeOff /> : <Eye />}
        </Button>
      </div>
    </FieldFrame>
  );
}
