import { signOut } from "@/auth";
import { ReportIssueButton } from "@/components/alerts/report-issue-button";
import { DeclareButton } from "@/components/incidents/declare-button";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { ActivePageBanner } from "@/components/oncall/active-page-banner";
import { AppSidebar } from "@/components/shell/app-sidebar";
import { UserMenu } from "@/components/shell/user-menu";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { env } from "@/lib/env";
import { can } from "@/server/auth/permissions";
import { requirePageUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/login" });
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  return (
    <SidebarProvider>
      <AppSidebar isAdmin={can(user, "admin")} simulator={env().SIMULATOR_ENABLED} />
      <SidebarInset className="min-w-0">
        <header className="bg-background sticky top-0 z-20 flex h-14 items-center gap-2 border-b px-4">
          <SidebarTrigger aria-label="Toggle navigation" />
          <div className="ml-auto flex items-center gap-2">
            {can(user, "respond") ? <DeclareButton size="sm" /> : <ReportIssueButton />}
            <NotificationBell />
            <UserMenu name={user.name} role={user.role} signOut={signOutAction} />
          </div>
        </header>
        <ActivePageBanner />
        <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
