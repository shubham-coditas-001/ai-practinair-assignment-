import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-card";
import { ForcedPasswordForm } from "@/components/auth/login-form";
import { safeCallbackUrl } from "@/server/auth/callback-url";
import { getSessionUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Change password" };

export default async function ChangePasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!user.mustChangePassword) redirect("/profile?tab=password");
  return (
    <AuthCard title="Change your password" description="Your current password was set by an Admin. Choose your own to continue.">
      <ForcedPasswordForm callbackUrl={safeCallbackUrl((await searchParams).callbackUrl)} email={user.email} />
    </AuthCard>
  );
}
