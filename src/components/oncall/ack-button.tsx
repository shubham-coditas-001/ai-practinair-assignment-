"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ackPageAction } from "./actions";
import { refreshMyPages } from "./use-my-pages";

export function AckButton({ pageId, size = "sm", className }: { pageId: string; size?: "sm" | "default"; className?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size={size} className={className} disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await ackPageAction({ pageId });
          if (!r.ok) toast.error(r.message);
          else toast.success(r.data.status !== "acknowledged" ? "This page was cancelled. No action needed." : r.data.mine ? "You acknowledged this page." : "Someone else already acknowledged this page.");
          refreshMyPages();
          router.refresh();
        })
      }
    >
      {pending ? "Acknowledging…" : "Acknowledge"}
    </Button>
  );
}
