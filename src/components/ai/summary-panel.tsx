"use client";

import { Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AiDraftBanner } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import type { AiDraft } from "@/server/ai/service";
import { DraftText } from "./draft-text";
import { requestDraft, shortenedNote } from "./request";

/** Never generates on its own: only when someone presses the button. */
export function SummaryPanel({ incidentId, timeZone }: { incidentId: string; timeZone: string }) {
  const [result, setResult] = useState<{ draft: AiDraft; at: Date } | null>(null);
  const [pending, start] = useTransition();
  const summarize = () =>
    start(async () => {
      const r = await requestDraft({ kind: "summary", incidentId });
      if (r.ok) setResult({ draft: r.draft, at: new Date() });
      else toast.error(r.message);
    });

  return (
    <div>
      <p role="status" className="sr-only">{result && !pending ? "Summary ready" : ""}</p>
      {!result ? (
        <Button variant="outline" onClick={summarize} disabled={pending}>
          <Sparkles aria-hidden /> {pending ? "Summarizing…" : "Summarize"}
        </Button>
      ) : (
        <AiDraftBanner note={shortenedNote(result.draft.truncated)}>
          <DraftText draft={result.draft} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-xs">
              As of {new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone }).format(result.at)}
            </span>
            <Button variant="ghost" size="sm" onClick={summarize} disabled={pending}>{pending ? "Refreshing…" : "Refresh"}</Button>
            <Button variant="ghost" size="sm" onClick={() => setResult(null)} disabled={pending}>Dismiss</Button>
          </div>
        </AiDraftBanner>
      )}
    </div>
  );
}
