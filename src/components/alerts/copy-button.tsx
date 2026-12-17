"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function CopyButton({ value, label }: { value: string; label: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Copied.");
    } catch {
      toast.error("Could not copy. Select the text and copy it yourself.");
    }
  };
  return <Button type="button" variant="ghost" size="icon-sm" aria-label={label} onClick={copy}><Copy /></Button>;
}
