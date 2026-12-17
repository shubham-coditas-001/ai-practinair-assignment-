"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

/** The detail panel. Closing it returns to the list with its filters. */
export function AlertSheet({ title, description, closeHref, children }: { title: string; description: string; closeHref: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <Sheet open onOpenChange={(open) => !open && router.push(closeHref, { scroll: false })}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="pr-6 break-words">{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="space-y-6 px-4 pb-6">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

export function RawPayload({ json }: { json: string }) {
  return (
    <Collapsible>
      <CollapsibleTrigger asChild><Button variant="outline" size="sm"><ChevronDown aria-hidden /> Raw payload</Button></CollapsibleTrigger>
      <CollapsibleContent><pre className="bg-muted mt-2 max-h-96 overflow-auto rounded-md p-3 font-mono text-xs">{json}</pre></CollapsibleContent>
    </Collapsible>
  );
}
