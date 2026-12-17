import type { StatusUpdate } from "@prisma/client";
import { Sparkles } from "lucide-react";
import { StatusBadge } from "@/components/shared/badges";
import { Markdown } from "@/components/shared/markdown";
import { RelativeTime } from "@/components/shared/time";
import { Badge } from "@/components/ui/badge";

export function UpdateItem({ update: u, timeZone }: { update: StatusUpdate & { author: { name: string } }; timeZone: string }) {
  return (
    <article className="space-y-2 rounded-lg border p-4">
      <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="secondary" className="capitalize">{u.audience}</Badge>
        <StatusBadge status={u.status} />
        {u.aiGenerated && <span className="flex items-center gap-1"><Sparkles className="size-3.5" aria-hidden /> AI-assisted</span>}
        <span>{u.author.name}</span>
        <RelativeTime iso={u.publishedAt.toISOString()} timeZone={timeZone} />
      </div>
      <Markdown>{u.body}</Markdown>
    </article>
  );
}
