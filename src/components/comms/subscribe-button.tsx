"use client";

import { Bell, BellRing } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setSubscriptionAction } from "./actions";

export function SubscribeButton({ kind, id, initial }: { kind: "incident" | "service"; id: string; initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  const toggle = () =>
    start(async () => {
      const r = await setSubscriptionAction({ kind, id, on: !on });
      if (!r.ok) return void toast.error(r.message);
      setOn(r.data.on);
      toast.success(r.data.on ? `You will receive updates about this ${kind}.` : "Unsubscribed.");
    });
  return (
    <Button variant="outline" size="sm" onClick={toggle} disabled={pending}>
      {on ? <BellRing aria-hidden /> : <Bell aria-hidden />}
      {on ? "Subscribed" : "Subscribe"}
    </Button>
  );
}
