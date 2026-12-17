"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function ConfirmAck({ pageId, token }: { pageId: string; token: string }) {
  const [state, setState] = useState<"idle" | "pending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  async function confirm() {
    setState("pending");
    setError(null);
    try {
      const res = await fetch(`/api/v1/pages/${pageId}/ack`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error?.message);
      setState("done");
      // Shows who acknowledged, which may be someone else.
      router.refresh();
    } catch (e) {
      setError((e instanceof Error && e.message) || "Could not acknowledge. Try again.");
      setState("idle");
    }
  }
  if (state === "done") return <p role="status">Recorded. This page will not escalate further.</p>;
  return (
    <>
      <Button className="h-12 w-full text-base" onClick={confirm} disabled={state === "pending"}>{state === "pending" ? "Acknowledging…" : "Acknowledge"}</Button>
      {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    </>
  );
}
