"use client";

import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Explains how a number is calculated, on hover and on keyboard focus. */
export function Definition({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className="size-6" aria-label={`How ${name} is calculated`}><Info className="size-3.5" /></Button>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">{children}</TooltipContent>
    </Tooltip>
  );
}

export function StatCard({ title, definition, value, children }: { title: string; definition: string; value: string; children?: React.ReactNode }) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="flex items-center justify-between px-4">
        <CardTitle className="text-muted-foreground text-sm font-medium">{title}</CardTitle>
        <Definition name={title}>{definition}</Definition>
      </CardHeader>
      <CardContent className="space-y-1 px-4">
        <p className="text-2xl font-semibold">{value}</p>
        <div className="text-muted-foreground space-y-0.5 text-sm">{children}</div>
      </CardContent>
    </Card>
  );
}

/** A chart with the same data as a table underneath. */
export function ChartCard({ title, table, children }: { title: string; table: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4"><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent className="space-y-2 px-4">
        {children}
        <Collapsible>
          <CollapsibleTrigger asChild><Button variant="link" size="sm" className="px-0">View as table</Button></CollapsibleTrigger>
          <CollapsibleContent>{table}</CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}
