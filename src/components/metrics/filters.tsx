"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Values = { days: string; severity?: string; service?: string; team?: string };
type Option = { id: string; name: string };
const ANY = "any";
const RANGES: Option[] = [{ id: "7", name: "Last 7 days" }, { id: "30", name: "Last 30 days" }, { id: "90", name: "Last 90 days" }, { id: "365", name: "Last 12 months" }];
const SEVERITIES: Option[] = ["SEV1", "SEV2", "SEV3", "SEV4"].map((s) => ({ id: s, name: s }));

/** Filters live in the URL, so a view can be shared. */
export function MetricsFilters({ values, services, teams }: { values: Values; services: Option[]; teams: Option[] }) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const set = (key: keyof Values, value: string) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...values, [key]: value === ANY ? undefined : value })) if (v) next.set(k, v);
    start(() => router.push(`${path}?${next}`));
  };
  const field = (key: keyof Values, label: string, options: Option[], any?: string) => (
    <div className="space-y-1">
      <Label htmlFor={`metrics-${key}`}>{label}</Label>
      <Select value={values[key] ?? ANY} onValueChange={(v) => set(key, v)}>
        <SelectTrigger id={`metrics-${key}`} className="w-44"><SelectValue /></SelectTrigger>
        <SelectContent>
          {any && <SelectItem value={ANY}>{any}</SelectItem>}
          {options.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
  return (
    <div className="flex flex-wrap gap-3" aria-busy={pending}>
      {field("days", "Period", RANGES)}
      {field("severity", "Severity", SEVERITIES, "All severities")}
      {field("service", "Service", services, "All services")}
      {field("team", "Team", teams, "All teams")}
    </div>
  );
}
