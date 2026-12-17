import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { userCtx, type UserCtx } from "./ctx";
import { DomainError } from "./errors";
import { logger } from "./logger";

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string; fields?: Record<string, string> };

export function zodFields(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) out[i.path.join(".") || "_"] ??= i.message;
  return out;
}

/**
 * Wraps a Server Action: signed-in user, Zod validation, domain errors to results.
 * Usage in a "use server" file: `export async function x(input: In) { return runAction(schema, input, (ctx, data) => ...) }`
 */
export async function runAction<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  fn: (ctx: UserCtx, data: z.output<S>) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const actor = await requireUser();
    const parsed = schema.safeParse(input);
    if (!parsed.success)
      return { ok: false, code: "invalid_payload", message: "Check the highlighted fields.", fields: zodFields(parsed.error) };
    return { ok: true, data: await fn(userCtx(actor), parsed.data) };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof DomainError) return { ok: false, code: e.code, message: e.message, fields: e.fields };
    logger.error({ err: e }, "server action failed");
    return { ok: false, code: "internal", message: "Something went wrong. Try again." };
  }
}
