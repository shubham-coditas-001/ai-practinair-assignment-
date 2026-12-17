"use client";

import { Check } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { acknowledgeAlertAction } from "./actions";

export function AcknowledgeButton({ alertId, title }: { alertId: string; title: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm" variant="outline" disabled={pending} aria-label={`Acknowledge ${title}`}
      onClick={() => start(async () => {
        const r = await acknowledgeAlertAction({ alertId });
        if (r.ok) toast.success("Alert acknowledged.");
        else toast.error(r.message);
      })}
    >
      <Check aria-hidden /> Acknowledge
    </Button>
  );
}
