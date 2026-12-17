import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";
import type { Actor } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { PATH_HEADER, withCallback } from "./callback-url";
import { can } from "./permissions";

/** Re-reads the user on every request, so deactivation and role changes apply at once. */
export const getSessionUser = cache(async () => {
  const id = (await auth())?.user?.id;
  if (!id) return null;
  return prisma.user.findFirst({
    where: { id, active: true },
    select: { id: true, name: true, email: true, role: true, timezone: true, mustChangePassword: true },
  });
});

/** For actions and APIs: throws 401 or 403. */
export async function requireUser(): Promise<Actor> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  if (user.mustChangePassword) throw new ForbiddenError("Change your password first.");
  return user;
}

/** For pages: redirects to login or to the password change, and remembers the page. */
export async function requirePageUser(): Promise<Actor> {
  const user = await getSessionUser();
  if (!user) redirect(withCallback("/login", (await headers()).get(PATH_HEADER)));
  if (user.mustChangePassword) redirect(withCallback("/change-password", (await headers()).get(PATH_HEADER)));
  return user;
}

/** For admin pages. Returns null when the caller should render <NotPermitted />. */
export async function requirePageAdmin(): Promise<Actor | null> {
  const user = await requirePageUser();
  return can(user, "admin") ? user : null;
}
