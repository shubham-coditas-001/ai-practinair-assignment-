"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Tabs as links, so each has its own URL. */
export function IncidentTabs({ number, postmortem }: { number: number; postmortem: boolean }) {
  const path = usePathname();
  const base = `/incidents/${number}`;
  const tabs = [
    { href: base, label: "Overview" },
    { href: `${base}/timeline`, label: "Timeline" },
    { href: `${base}/tasks`, label: "Tasks & decisions" },
    { href: `${base}/updates`, label: "Updates" },
    ...(postmortem ? [{ href: `${base}/postmortem`, label: "Postmortem" }] : []),
  ];
  return (
    <nav aria-label="Incident sections" className="flex gap-1 overflow-x-auto border-b">
      {tabs.map((t) => (
        <Link
          key={t.href} href={t.href} scroll={false} aria-current={path === t.href ? "page" : undefined}
          className={cn("-mb-px border-b-2 border-transparent px-3 py-2 whitespace-nowrap", path === t.href ? "border-primary font-medium" : "text-muted-foreground hover:text-foreground")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
