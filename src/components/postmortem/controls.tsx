"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/action";
import { ROOT_CAUSE_CATEGORIES, SECTIONS } from "@/server/postmortem/sections";
import { addCommentAction, moveAction, requestPostmortemAction, resolveCommentAction, setCategoryAction, setNoActionAction } from "./actions";

/** Runs an action and reports the result. Returns field errors through onError. */
function useSubmit() {
  const [pending, start] = useTransition();
  const run = (call: () => Promise<ActionResult<void>>, success: string, done?: () => void, onError?: (message: string) => void) =>
    start(async () => {
      const r = await call();
      if (r.ok) {
        toast.success(success);
        return done?.();
      }
      const message = Object.values(r.fields ?? {})[0] ?? r.message;
      if (onError) onError(message);
      else toast.error(r.message);
    });
  return { pending, run };
}

export function MoveButton({ postmortemId, to, variant, success, children }: {
  postmortemId: string; to: "in_review" | "published" | "draft"; variant?: "outline"; success: string; children: React.ReactNode;
}) {
  const { pending, run } = useSubmit();
  return <Button size="sm" variant={variant} disabled={pending} onClick={() => run(() => moveAction({ postmortemId, to }), success)}>{children}</Button>;
}

export function RequestPostmortem({ incidentId }: { incidentId: string }) {
  const { pending, run } = useSubmit();
  return <Button disabled={pending} onClick={() => run(() => requestPostmortemAction({ incidentId }), "Postmortem started")}>Start a postmortem</Button>;
}

export function CategorySelect({ postmortemId, value }: { postmortemId: string; value: string | null }) {
  const { pending, run } = useSubmit();
  return (
    <div className="space-y-2">
      <Label htmlFor="pm-category">Root cause category</Label>
      <Select value={value ?? ""} disabled={pending} onValueChange={(category) => run(() => setCategoryAction({ postmortemId, category }), "Category saved")}>
        <SelectTrigger id="pm-category" className="w-64"><SelectValue placeholder="Choose a category" /></SelectTrigger>
        <SelectContent>{ROOT_CAUSE_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

export function NoActionForm({ postmortemId, reason }: { postmortemId: string; reason: string | null }) {
  const { pending, run } = useSubmit();
  const [value, setValue] = useState(reason ?? "");
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        run(() => setNoActionAction({ postmortemId, reason: value }), value.trim() ? "Reason saved" : "Reason removed", undefined, setError);
      }}
    >
      <Label htmlFor="pm-no-action">No action needed? Say why</Label>
      <div className="flex gap-2">
        <Input id="pm-no-action" value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!!error} aria-describedby="pm-no-action-error" />
        <Button type="submit" variant="outline" disabled={pending || value.trim() === (reason ?? "")}>Save</Button>
      </div>
      <p id="pm-no-action-error" role="alert" className="text-destructive text-sm">{error}</p>
    </form>
  );
}

export function CommentForm({ postmortemId }: { postmortemId: string }) {
  const { pending, run } = useSubmit();
  const [section, setSection] = useState("summary");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        run(() => addCommentAction({ postmortemId, section, body }), "Comment added", () => setBody(""), setError);
      }}
    >
      <Label htmlFor="pm-comment-section">Section</Label>
      <Select value={section} onValueChange={setSection}>
        <SelectTrigger id="pm-comment-section" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>{SECTIONS.map((s) => <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>)}</SelectContent>
      </Select>
      <Label htmlFor="pm-comment">Comment</Label>
      <Textarea id="pm-comment" value={body} onChange={(e) => setBody(e.target.value)} aria-invalid={!!error} aria-describedby="pm-comment-error" />
      <p id="pm-comment-error" role="alert" className="text-destructive text-sm">{error}</p>
      <Button type="submit" size="sm" disabled={pending}>Add comment</Button>
    </form>
  );
}

export function ResolveComment({ commentId, resolved }: { commentId: string; resolved: boolean }) {
  const { pending, run } = useSubmit();
  return (
    <Button variant="ghost" size="sm" disabled={pending}
      onClick={() => run(() => resolveCommentAction({ commentId, resolved: !resolved }), resolved ? "Comment reopened" : "Comment resolved")}>
      {resolved ? "Reopen" : "Resolve"}
    </Button>
  );
}
