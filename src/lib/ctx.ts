import type { SystemRole } from "@prisma/client";
import { prisma, type Db } from "./db";

export type Actor = { id: string; name: string; email: string; role: SystemRole; timezone: string };

/** Passed first to every service function. A null actor means the system acts. */
export type Ctx = { actor: Actor | null; db: Db; now: () => Date };
/** A context whose actor is a signed-in user. */
export type UserCtx = Ctx & { actor: Actor };

export const systemCtx = (now: () => Date = () => new Date()): Ctx => ({ actor: null, db: prisma, now });
export const userCtx = (actor: Actor, now: () => Date = () => new Date()): UserCtx => ({ actor, db: prisma, now });

/** Runs fn in a transaction, joining the current one if ctx already has it. */
export async function inTx<C extends Ctx, T>(ctx: C, fn: (ctx: C) => Promise<T>): Promise<T> {
  if (ctx.db !== prisma) return fn(ctx);
  return prisma.$transaction((tx) => fn({ ...ctx, db: tx }));
}
