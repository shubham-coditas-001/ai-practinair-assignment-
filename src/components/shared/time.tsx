"use client";

import { useEffect, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDateTime, formatDuration, formatRelative } from "@/lib/time";

function useNow(everyMs: number, on = true) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    if (!on) return;
    const t = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(t);
  }, [everyMs, on]);
  return now;
}

/** "4 min ago" with the absolute time in a tooltip. Pass ISO strings. */
export function RelativeTime({ iso, timeZone }: { iso: string; timeZone: string }) {
  const now = useNow(30_000);
  const d = new Date(iso);
  const absolute = formatDateTime(d, timeZone);
  return (
    <Tooltip>
      <TooltipTrigger asChild><time dateTime={iso} tabIndex={0}>{now ? formatRelative(d, now) : absolute}</time></TooltipTrigger>
      <TooltipContent>{absolute} ({timeZone})</TooltipContent>
    </Tooltip>
  );
}

/** Counts up from `from`; stops at `to` when given. */
export function DurationTimer({ from, to }: { from: string; to?: string | null }) {
  const now = useNow(1000, !to);
  const end = to ? new Date(to) : now;
  return <span className="tabular-nums">{end ? formatDuration(end.getTime() - new Date(from).getTime()) : "–"}</span>;
}
