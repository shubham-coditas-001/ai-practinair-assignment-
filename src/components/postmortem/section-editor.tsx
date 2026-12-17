"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AiDraftSection } from "@/components/ai/draft-section";
import { Markdown } from "@/components/shared/markdown";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Field } from "@/server/postmortem/sections";
import { saveSectionAction } from "./actions";

const AUTOSAVE_MS = 1500;
type Status = { kind: "idle" | "unsaved" | "saving" | "saved" } | { kind: "error"; message: string } | { kind: "conflict"; theirs: string };
const STATUS: Record<string, string> = { idle: "", unsaved: "Not saved yet", saving: "Saving…", saved: "Saved" };

type Props = { postmortemId: string; field: Field; stored: string; ai?: { incidentId: string; section: "summary" | "root_cause" } };

/** One autosaved Markdown field. Text typed here is never replaced without a choice by its writer. */
export function SectionEditor({ postmortemId, field, stored, ai }: Props) {
  const [text, setText] = useState(stored);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [preview, setPreview] = useState(false);
  const latest = useRef(stored);
  /** What the server had when this writer started from it. */
  const base = useRef(stored);
  const busy = useRef(false);
  const blocked = useRef(false);

  const save = useCallback(async () => {
    if (busy.current || blocked.current) return;
    busy.current = true;
    // Loops while the writer types during a save, so requests stay in order.
    while (latest.current !== base.current) {
      const sending = latest.current;
      setStatus({ kind: "saving" });
      const r = await saveSectionAction({ postmortemId, section: field.key, text: sending, base: base.current }).catch(() => null);
      if (!r?.ok) {
        setStatus({ kind: "error", message: r?.fields?.text ?? r?.message ?? "Could not save. Check your connection." });
        break;
      }
      if (r.data.conflictWith !== null) {
        blocked.current = true;
        setStatus({ kind: "conflict", theirs: r.data.conflictWith });
        break;
      }
      base.current = sending;
      setStatus({ kind: "saved" });
    }
    busy.current = false;
  }, [postmortemId, field.key]);

  useEffect(() => {
    if (text === base.current) return;
    const t = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [text, save]);

  // Takes over another person's saved text only when this field has no unsaved text.
  useEffect(() => {
    if (busy.current || latest.current !== base.current) return;
    base.current = latest.current = stored;
    setText(stored);
  }, [stored]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (latest.current !== base.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const change = (value: string) => {
    latest.current = value;
    setText(value);
    if (!blocked.current) setStatus({ kind: "unsaved" });
  };
  const settle = (theirs: string, keepMine: boolean) => {
    base.current = theirs;
    blocked.current = false;
    if (keepMine) return void save();
    latest.current = theirs;
    setText(theirs);
    setStatus({ kind: "saved" });
  };
  const inputId = `pm-${field.key}`;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={inputId}>{field.label}</Label>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground text-xs" aria-live="polite">{STATUS[status.kind]}</span>
          <Button type="button" variant="ghost" size="sm" aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? "Edit" : "Preview"}</Button>
        </div>
      </div>
      {preview ? (
        <div className="min-h-20 rounded-md border p-3">{text ? <Markdown>{text}</Markdown> : <p className="text-muted-foreground">Nothing to preview.</p>}</div>
      ) : (
        <Textarea id={inputId} value={text} placeholder={field.prompt} rows={4} onChange={(e) => change(e.target.value)} onBlur={() => void save()} />
      )}
      {status.kind === "error" && (
        <p role="alert" className="text-destructive flex items-center gap-2 text-sm">
          {status.message} <Button type="button" variant="outline" size="sm" onClick={() => void save()}>Try again</Button>
        </p>
      )}
      {status.kind === "conflict" && (
        <Alert variant="destructive">
          <AlertTitle>Someone else changed this section</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>Your text above is kept but not saved. The saved version is:</p>
            <div className="text-foreground w-full rounded-md border p-2 whitespace-pre-wrap">{status.theirs || "(empty)"}</div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => settle(status.theirs, true)}>Save mine instead</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => settle(status.theirs, false)}>Use the saved version</Button>
            </div>
          </AlertDescription>
        </Alert>
      )}
      {ai && (
        <AiDraftSection incidentId={ai.incidentId} section={ai.section}
          onInsert={(draft) => change(latest.current.trim() ? `${latest.current.trimEnd()}\n\n${draft}` : draft)} />
      )}
    </div>
  );
}
