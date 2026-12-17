import type { Metadata } from "next";
import { DetailsForm, PasswordForm, PreferencesGrid } from "@/components/auth/profile-forms";
import { PageHeader } from "@/components/shared/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { userCtx } from "@/lib/ctx";
import { getPreferences } from "@/server/auth/preferences";
import { requirePageUser } from "@/server/auth/session";
import { getProfile } from "@/server/auth/users";

export const metadata: Metadata = { title: "Profile" };
const TABS = ["details", "notifications", "password"];

export default async function ProfilePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = userCtx(await requirePageUser());
  const { tab } = await searchParams;
  const [profile, preferences] = await Promise.all([getProfile(ctx), getPreferences(ctx)]);
  return (
    <>
      <PageHeader title="Profile" description="Your details and how IncidentHub reaches you." />
      <Tabs defaultValue={typeof tab === "string" && TABS.includes(tab) ? tab : "details"} className="gap-4">
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          <TabsTrigger value="password">Password</TabsTrigger>
        </TabsList>
        <TabsContent value="details"><DetailsForm profile={profile} /></TabsContent>
        <TabsContent value="notifications"><PreferencesGrid rows={preferences} /></TabsContent>
        <TabsContent value="password"><PasswordForm email={profile.email} /></TabsContent>
      </Tabs>
    </>
  );
}
