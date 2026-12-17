"use client";

import { Activity, Bell, BookText, CalendarClock, ChartLine, CheckSquare, FlaskConical, History, House, KeyRound, ListOrdered, Server, Siren, Users, UsersRound, Workflow } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";

const MAIN = [
  { href: "/", label: "Home", icon: House },
  { href: "/alerts", label: "Alerts", icon: Bell },
  { href: "/incidents", label: "Incidents", icon: Siren },
  { href: "/tasks", label: "My tasks", icon: CheckSquare },
  { href: "/postmortems", label: "Postmortems", icon: BookText },
  { href: "/services", label: "Services", icon: Server },
  { href: "/teams", label: "Teams", icon: UsersRound },
  { href: "/oncall", label: "On-call", icon: CalendarClock },
  { href: "/metrics", label: "Metrics", icon: ChartLine },
];
const ADMIN = [
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/escalation", label: "Escalation", icon: Workflow },
  { href: "/admin/integrations", label: "Integrations", icon: KeyRound },
  { href: "/admin/triage", label: "Triage rules", icon: ListOrdered },
  { href: "/admin/simulator", label: "Simulator", icon: FlaskConical },
  { href: "/admin/audit", label: "Audit log", icon: History },
];

export function AppSidebar({ isAdmin, simulator }: { isAdmin: boolean; simulator: boolean }) {
  const path = usePathname();
  const { setOpenMobile } = useSidebar();
  const menu = (items: typeof MAIN) => (
    <SidebarMenu>
      {items.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <SidebarMenuItem key={href}>
            <SidebarMenuButton asChild isActive={active}>
              <Link href={href} aria-current={active ? "page" : undefined} onClick={() => setOpenMobile(false)}>
                <Icon aria-hidden />
                <span>{label}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
  return (
    <Sidebar>
      <SidebarHeader>
        <Link href="/" className="flex items-center gap-2 px-2 py-1.5 font-semibold">
          <Activity className="text-primary size-5" aria-hidden /> IncidentHub
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup><SidebarGroupContent>{menu(MAIN)}</SidebarGroupContent></SidebarGroup>
        {isAdmin && (
          <SidebarGroup>
            <SidebarGroupLabel>Admin</SidebarGroupLabel>
            <SidebarGroupContent>{menu(ADMIN.filter((i) => simulator || i.href !== "/admin/simulator"))}</SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>
    </Sidebar>
  );
}
