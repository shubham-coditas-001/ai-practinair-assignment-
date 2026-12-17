"use client";

import { Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AiDraftBanner } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import type { AiDraft, PostmortemSection } from "@/server/ai/service";
import { DraftText } from "./draft-text";
import { requestDraft, shortenedNote } from "./request";

/** For the postmortem editor. Render only when aiEnabled(). Nothing is inserted until the person accepts it. */
export function AiDraftSection({ incidentId, section, onInsert }: {
  incidentId: string; section: PostmortemSection; onInsert: (text: string) => void;
}) {
  const [draft, setDraft] = useState<AiDraft | null>(null);
  const [pending, start] = useTransition();
  const create = () =>
    start(async () => {
      const r = await requestDraft({ kind: "postmortem", incidentId, section });
      if (r.ok) setDraft(r.draft);
      else toast.error(r.message);
    });
  if (!draft)
    return (
      <Button type="button" variant="outline" size="sm" onClick={create} disabled={pending}>
        <Sparkles aria-hidden /> {pending ? "Drafting…" : "Draft with AI"}
      </Button>
    );
  return (
    <AiDraftBanner note={shortenedNote(draft.truncated)}>
      <DraftText draft={draft} />
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={() => { onInsert(draft.text); setDraft(null); }}>Insert</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>Discard</Button>
      </div>
    </AiDraftBanner>
  );
}
