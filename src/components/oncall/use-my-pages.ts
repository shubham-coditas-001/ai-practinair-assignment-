"use client";

import { useCallback, useEffect, useState } from "react";
import type { BellItem } from "@/server/notifications/service";
import type { ActivePage } from "@/server/oncall/service";

export type MyPages = { unread: number; items: BellItem[]; pages: ActivePage[] };
const CHANGED = "incidenthub:pages-changed";
/** Tells the bell and the banner to refetch at once. */
export const refreshMyPages = () => window.dispatchEvent(new Event(CHANGED));

/** The user's notifications and unanswered pages, refreshed every 5 seconds. Keeps the last data when offline. */
export function useMyPages(initial: MyPages) {
  const [data, setData] = useState(initial);
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/pages/mine", { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } catch {
      // Offline: the next poll tries again.
    }
  }, []);
  useEffect(() => {
    const t = setInterval(load, 5000);
    window.addEventListener(CHANGED, load);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(t);
      window.removeEventListener(CHANGED, load);
      window.removeEventListener("focus", load);
    };
  }, [load]);
  return data;
}
