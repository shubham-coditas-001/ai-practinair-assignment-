"use client";

import type { IncidentSeverity } from "@prisma/client";
import { SeverityBadge } from "@/components/shared/badges";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SEVERITIES, SEVERITY_MEANING } from "@/server/incidents/rules";

export function SeverityCards({ value, onChange, suggested, exclude }: {
  value: IncidentSeverity | null; onChange: (s: IncidentSeverity) => void; suggested?: string | null; exclude?: IncidentSeverity;
}) {
  return (
    <RadioGroup aria-label="Severity" value={value ?? ""} onValueChange={(v) => onChange(v as IncidentSeverity)} className="gap-2 sm:grid-cols-2">
      {SEVERITIES.filter((s) => s !== exclude).map((s) => (
        <Label key={s} className="has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal">
          <RadioGroupItem value={s} className="mt-0.5" />
          <span className="space-y-1">
            <span className="flex flex-wrap gap-1.5"><SeverityBadge severity={s} />{suggested === s && <Badge variant="outline">Suggested</Badge>}</span>
            <span className="text-muted-foreground block text-xs leading-snug">{SEVERITY_MEANING[s]}</span>
          </span>
        </Label>
      ))}
    </RadioGroup>
  );
}
