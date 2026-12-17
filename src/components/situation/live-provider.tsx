"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const POLL_MS = 5_000;
const RETRY_MS = 10_000;
/** The server pings every 20 s; two missed pings mean the stream is dead. */
const SILENCE_MS = 50_000;
type State = "live" | "reconnecting" | "polling";
export type MajorChange = { id: string; text: string; mine: boolean } | null;

/**
 * Refreshes the page's server data when the incident changes, and shows how fresh it is.
 * router.refresh keeps client state, so text being typed survives.
 */
export function LiveProvider({ incidentId, lastChange }: { incidentId: string; lastChange: MajorChange }) {
  const router = useRouter();
  const [state, setState] = useState<State>("reconnecting");

  useEffect(() => {
    let source: EventSource | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let fallback: ReturnType<typeof setTimeout> | undefined;
    let silence: ReturnType<typeof setTimeout> | undefined;
    let soon: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;

    /** One change often sends several hints; they share one refresh. */
    const refresh = () => {
      soon ??= setTimeout(() => {
        soon = undefined;
        router.refresh();
      }, 250);
    };
    const down = () => {
      if (fallback || poll) return;
      setState("reconnecting");
      fallback = setTimeout(() => {
        fallback = undefined;
        setState("polling");
        router.refresh();
        poll = setInterval(() => router.refresh(), POLL_MS);
      }, 3_000);
    };
    const up = () => {
      clearTimeout(fallback);
      clearInterval(poll);
      fallback = poll = undefined;
      setState("live");
    };
    const heard = () => {
      clearTimeout(silence);
      silence = setTimeout(() => {
        down();
        connect();
      }, SILENCE_MS);
    };
    function connect() {
      source?.close();
      clearTimeout(retry);
      const s = (source = new EventSource(`/api/stream/incidents/${incidentId}`));
      s.addEventListener("ready", () => {
        up();
        heard();
        refresh(); // Catches anything missed since the page loaded or the stream dropped.
      });
      s.addEventListener("ping", heard);
      s.addEventListener("hint", () => {
        heard();
        refresh();
      });
      s.onerror = () => {
        down();
        // The browser retries dropped connections itself, but gives up after an HTTP error.
        if (s.readyState === EventSource.CLOSED) retry = setTimeout(connect, RETRY_MS);
      };
    }
    down(); // Polling starts if the first connection is slow or blocked.
    connect();
    return () => {
      source?.close();
      [retry, fallback, silence, soon].forEach(clearTimeout);
      clearInterval(poll);
    };
  }, [incidentId, router]);

  const seen = useRef(lastChange?.id);
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    if (!lastChange || lastChange.id === seen.current) return;
    seen.current = lastChange.id;
    if (lastChange.mine) return;
    toast.info(lastChange.text);
    setAnnouncement(lastChange.text);
  }, [lastChange]);

  const label = { live: "Live", reconnecting: "Reconnecting", polling: "Polling" }[state];
  return (
    <>
      <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs" title={state === "polling" ? "Live updates are unavailable. Refreshing every 5 seconds." : undefined}>
        <span className={cn("size-2 rounded-full", { live: "bg-success", reconnecting: "bg-sev3", polling: "bg-neutral" }[state])} aria-hidden />
        {label}
      </span>
      <span className="sr-only" aria-live="polite">{announcement}</span>
    </>
  );
}

/** Refreshes a page without its own stream, such as Home. */
export function AutoRefresh({ everyMs }: { everyMs: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), everyMs);
    return () => clearInterval(t);
  }, [everyMs, router]);
  return null;
}
