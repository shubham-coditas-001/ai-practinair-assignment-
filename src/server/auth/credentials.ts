import { compare, hash } from "bcryptjs";
import { systemCtx } from "@/lib/ctx";
import { logger } from "@/lib/logger";
import { withSpan } from "@/lib/telemetry";
import { clearAttempts, reserveAttempt } from "./lockout";

export const BCRYPT_COST = 12;
export const hashPassword = (password: string) => hash(password, BCRYPT_COST);

// Compared when the email is unknown, so timing does not reveal which emails exist.
let dummy: Promise<string> | undefined;

/**
 * Returns the user for correct credentials of an active account, otherwise null.
 * The caller cannot tell a wrong password, an unknown email, an inactive account and a lockout apart.
 */
export async function verifyCredentials(emailInput: string, password: string, ip: string, now?: () => Date) {
  return withSpan("auth.verifyCredentials", {}, async () => {
    const ctx = systemCtx(now);
    const email = emailInput.trim().toLowerCase();
    const scope = `login:${email}|${ip}`;
    if (!(await reserveAttempt(ctx, scope))) {
      logger.warn("sign-in refused: too many failures");
      return null;
    }
    const user = await ctx.db.user.findUnique({ where: { email } });
    const ok = await compare(password, user?.passwordHash ?? (await (dummy ??= hashPassword("not a real password"))));
    if (!user || !ok || !user.active) return null;
    await clearAttempts(ctx, scope);
    await ctx.db.user.update({ where: { id: user.id }, data: { lastSignInAt: ctx.now() } });
    return { id: user.id, name: user.name, email: user.email };
  });
}
