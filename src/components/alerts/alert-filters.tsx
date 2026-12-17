"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Option = { value: string; label: string };
const STATUS: Option[] = [
  { value: "open", label: "Open" }, { value: "triggered", label: "Triggered" }, { value: "acked", label: "Acknowledged" },
  { value: "resolved", label: "Resolved" }, { value: "all", label: "All" },
];
const SEVERITY: Option[] = ["critical", "high", "warning", "info"].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }));

/** Filters live in the URL, so they survive a reload. Also refreshes the list while the tab is visible. */
export function AlertFilters({ services, sources }: { services: Option[]; sources: string[] }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();

  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), 15_000);
    return () => clearInterval(t);
  }, [router]);

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value === "any") next.delete(key);
    else next.set(key, value);
    next.delete("page");
    next.delete("alert");
    router.push(`${path}?${next}`);
  };
  const any = (label: string) => ({ value: "any", label });
  const filter = (key: string, label: string, options: Option[], fallback: string) => (
    <div className="space-y-1">
      <Label htmlFor={`filter-${key}`}>{label}</Label>
      <Select value={params.get(key) ?? fallback} onValueChange={(v) => set(key, v)}>
        <SelectTrigger id={`filter-${key}`} className="w-44"><SelectValue /></SelectTrigger>
        <SelectContent>{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
  return (
    <div className="flex flex-wrap gap-3">
      {filter("status", "Status", STATUS, "open")}
      {filter("severity", "Severity", [any("Any severity"), ...SEVERITY], "any")}
      {filter("service", "Service", [any("Any service"), ...services], "any")}
      {filter("source", "Source", [any("Any source"), ...sources.map((s) => ({ value: s, label: s }))], "any")}
    </div>
  );
}
