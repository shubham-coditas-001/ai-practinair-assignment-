import { compare } from "bcryptjs";
import { prisma } from "@/lib/db";

// Compared when the email is unknown, so timing does not reveal which emails exist.
const DUMMY_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO7ZqmLxQb8f4vUNwvU6cW8nYq9aX6m3K";

/** Returns the user for correct credentials of an active account, otherwise null. */
export async function verifyCredentials(email: string, password: string, _ip: string) {
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  const ok = await compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok || !user.active) return null;
  await prisma.user.update({ where: { id: user.id }, data: { lastSignInAt: new Date() } });
  return { id: user.id, name: user.name, email: user.email };
}
