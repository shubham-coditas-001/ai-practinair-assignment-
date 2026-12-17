"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { ActionResult } from "@/lib/action";

export type Errors = Record<string, string>;

export function Field({ label, htmlFor, error, hint, children }: {
  label: string; htmlFor?: string; error?: string; hint?: string; children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    </div>
  );
}

/** A dialog around one Server Action. A failure keeps what was typed and shows the reason. */
export function FormDialog<T>({ open, onOpenChange, title, description, submitLabel, submit, onDone, success, destructive, children }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  submitLabel: string;
  submit: () => Promise<ActionResult<T>>;
  onDone?: (data: T) => void;
  success?: string;
  destructive?: boolean;
  children: (errors: Errors) => React.ReactNode;
}) {
  const [failure, setFailure] = useState<{ message: string; fields: Errors } | null>(null);
  const [pending, start] = useTransition();
  const change = (next: boolean) => {
    if (!next) setFailure(null);
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={description ? undefined : "sr-only"}>{description ?? title}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            start(async () => {
              const r = await submit();
              if (!r.ok) return setFailure({ message: r.message, fields: r.fields ?? {} });
              change(false);
              if (success) toast.success(success);
              onDone?.(r.data);
            });
          }}
        >
          {failure && <Alert variant="destructive"><AlertDescription>{failure.message}</AlertDescription></Alert>}
          {children(failure?.fields ?? {})}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => change(false)}>Cancel</Button>
            <Button type="submit" disabled={pending} variant={destructive ? "destructive" : "default"}>{pending ? "Saving…" : submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
