"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SEVERITIES, STATUSES } from "@/server/incidents/rules";

const ANY = "any";
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Filters live in the URL, so a view can be shared and survives a reload. */
export function IncidentFilters({ services }: { services: { key: string; name: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value && value !== ANY) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    router.push(next.size ? `${path}?${next}` : path);
  };
  const pick = (key: string, label: string, options: { value: string; label: string }[]) => (
    <div className="space-y-1">
      <Label htmlFor={`filter-${key}`} className="text-xs">{label}</Label>
      <Select value={params.get(key) ?? ANY} onValueChange={(v) => set(key, v)}>
        <SelectTrigger id={`filter-${key}`} className="min-w-32"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>Any</SelectItem>
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
  return (
    <div role="search" className="flex flex-wrap items-end gap-3">
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          set("q", String(new FormData(e.currentTarget).get("q") ?? "").trim());
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="filter-q" className="text-xs">Search</Label>
          <Input id="filter-q" name="q" type="search" maxLength={200} key={params.get("q")} defaultValue={params.get("q") ?? ""} placeholder="Title or INC-142" />
        </div>
        <Button type="submit" variant="outline" size="icon" aria-label="Search incidents"><Search aria-hidden /></Button>
      </form>
      {pick("status", "Status", [{ value: "active", label: "Active" }, ...STATUSES.map((s) => ({ value: s, label: cap(s) }))])}
      {pick("severity", "Severity", SEVERITIES.map((s) => ({ value: s, label: s })))}
      {pick("service", "Service", services.map((s) => ({ value: s.key, label: s.name })))}
      {(["from", "to"] as const).map((k) => (
        <div key={k} className="space-y-1">
          <Label htmlFor={`filter-${k}`} className="text-xs">Declared {k} (UTC)</Label>
          <Input id={`filter-${k}`} type="date" value={params.get(k) ?? ""} onChange={(e) => set(k, e.target.value)} />
        </div>
      ))}
      {params.size > 0 && <Button variant="ghost" onClick={() => router.push(path)}>Clear</Button>}
    </div>
  );
}
