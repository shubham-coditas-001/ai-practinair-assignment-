"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Markdown } from "@/components/shared/markdown";
import type { AiDraft } from "@/server/ai/service";

/** The draft, followed by links to the timeline entries it cites. */
export function DraftText({ draft }: { draft: AiDraft }) {
  const { number } = useParams<{ number: string }>();
  return (
    <div className="space-y-2 text-sm">
      <Markdown>{draft.text}</Markdown>
      {draft.citations.length > 0 && (
        <ul aria-label="Timeline entries cited" className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {draft.citations.map((c) => (
            <li key={c.ref}>
              <Link href={`/incidents/${number}/timeline#event-${c.eventId}`} className="underline">[{c.ref}] {c.label}</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
