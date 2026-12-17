import { BellRing, CircleDot, ListChecks, Megaphone, Pencil, TriangleAlert, Users, type LucideIcon } from "lucide-react";
import type { EventGroup } from "@/server/timeline/describe";

const ICON: Record<EventGroup, LucideIcon> = {
  alert: TriangleAlert, page: BellRing, incident: CircleDot, people: Users, work: ListChecks, comms: Megaphone, note: Pencil,
};
export function EventIcon({ group }: { group: EventGroup }) {
  const Icon = ICON[group];
  return <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />;
}
