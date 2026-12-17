"use server";

import { AuthError } from "next-auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import { runAction, type ActionResult } from "@/lib/action";
import { zodFields } from "@/lib/zod-fields";
import { userCtx } from "@/lib/ctx";
import { DomainError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { safeCallbackUrl } from "@/server/auth/callback-url";
import { setPreference } from "@/server/auth/preferences";
import { changePasswordInput, preferenceInput, profileInput } from "@/server/auth/schemas";
import { getSessionUser } from "@/server/auth/session";
import { changePassword, updateProfile } from "@/server/auth/users";

export type FormState = { message: string; fields?: Record<string, string>; email?: string } | null;

const text = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
};

export async function signInAction(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email");
  try {
    await signIn("credentials", { email, password: text(form, "password"), redirect: false });
  } catch (e) {
    if (!(e instanceof AuthError)) throw e;
    if (e.type !== "CredentialsSignin") {
      logger.error({ err: e }, "sign-in failed");
      return { message: "Sign-in is not available right now. Try again.", email };
    }
    // One message for every cause, including a lockout, so it reveals nothing about the account.
    return { message: "The email or password is incorrect. Five failed attempts lock sign-in for 15 minutes.", email };
  }
  redirect(safeCallbackUrl(text(form, "callbackUrl")));
}

/** Used at first sign-in. runAction refuses users who must change their password, so this reads the session itself. */
export async function forcedPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const parsed = changePasswordInput.safeParse({
    current: text(form, "current"), password: text(form, "password"), confirm: text(form, "confirm"),
  });
  if (!parsed.success) return { message: "Check the highlighted fields.", fields: zodFields(parsed.error) };
  try {
    await changePassword(userCtx(user), parsed.data);
  } catch (e) {
    if (e instanceof DomainError) return { message: e.message, fields: e.fields };
    throw e;
  }
  redirect(safeCallbackUrl(text(form, "callbackUrl")));
}

export async function changePasswordAction(input: unknown): Promise<ActionResult> {
  return runAction(changePasswordInput, input, async (ctx, data) => {
    await changePassword(ctx, data);
    return undefined;
  });
}

export async function updateProfileAction(input: unknown): Promise<ActionResult> {
  return runAction(profileInput, input, async (ctx, data) => {
    await updateProfile(ctx, data);
    revalidatePath("/", "layout");
    return undefined;
  });
}

export async function setPreferenceAction(input: unknown): Promise<ActionResult> {
  return runAction(preferenceInput, input, async (ctx, data) => {
    await setPreference(ctx, data);
    revalidatePath("/profile");
    return undefined;
  });
}
