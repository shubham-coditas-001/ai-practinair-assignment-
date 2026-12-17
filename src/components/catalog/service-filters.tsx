"use client";

import { usePathname, useRouter } from "next/navigation";
import { SelectField, type Option } from "./fields";

const ALL = "all";
const option = (id: string) => ({ id, name: id[0].toUpperCase() + id.slice(1) });

/** Keeps the filters in the URL. */
export function ServiceFilters({ teams, value }: { teams: Option[]; value: { team?: string; tier?: string; health?: string; show?: string } }) {
  const router = useRouter();
  const path = usePathname();
  const set = (name: string, v: string) => {
    const q = new URLSearchParams(Object.entries(value).filter((e): e is [string, string] => !!e[1]));
    if (v === ALL) q.delete(name);
    else q.set(name, v);
    router.push(q.size ? `${path}?${q}` : path);
  };
  const select = (name: "team" | "tier" | "health" | "show", label: string, all: string, options: Option[]) => (
    <div className="w-full sm:w-44">
      <SelectField id={`filter-${name}`} label={label} value={value[name] ?? ALL} onChange={(v) => set(name, v)} options={[{ id: ALL, name: all }, ...options]} />
    </div>
  );
  return (
    <div className="flex flex-wrap gap-3">
      {select("team", "Team", "All teams", teams)}
      {select("tier", "Tier", "All tiers", ["critical", "high", "low"].map(option))}
      {select("health", "Health", "Any health", ["operational", "degraded", "outage"].map(option))}
      {select("show", "Show", "Active", [{ id: "archived", name: "Archived" }])}
    </div>
  );
}
