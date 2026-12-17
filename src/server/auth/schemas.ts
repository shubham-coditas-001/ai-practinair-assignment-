import { z } from "zod";
import { id } from "@/lib/schemas";
import { isTimeZone } from "@/lib/time";

export const PASSWORD_MIN = 12;

/** bcrypt ignores everything after 72 bytes, so longer passwords are refused instead of silently cut. */
export const password = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .refine((v) => new TextEncoder().encode(v).length <= 72, "Use a shorter password (72 bytes at most).");

const name = z.string().trim().min(1, "Enter a name.").max(100, "Use at most 100 characters.");
const phone = z
  .string()
  .trim()
  .max(30, "Use at most 30 characters.")
  .regex(/^[+\d\s().-]*$/, "Use digits, spaces and + only.")
  .transform((v) => v || null);
const timezone = z.string().refine(isTimeZone, "Choose a valid timezone.");
const role = z.enum(["ADMIN", "RESPONDER", "VIEWER"], "Choose a role.");

export const userFields = z.object({
  name,
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  role,
  phone,
  timezone,
  teamIds: z.array(id).max(50).transform((v) => [...new Set(v)]),
});
export const createUserInput = userFields.extend({ password });
export const updateUserInput = userFields.extend({ id });
export const setActiveInput = z.object({ id, active: z.boolean() });
export const resetPasswordInput = z.object({ id, password });
export const profileInput = z.object({ name, phone, timezone });
export const changePasswordInput = z
  .object({ current: z.string().min(1, "Enter your current password."), password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords do not match." })
  .refine((v) => v.password !== v.current, { path: ["password"], message: "The new password must differ from the current one." });
export const preferenceInput = z.object({ event: z.string(), channel: z.enum(["in_app", "email"]), enabled: z.boolean() });
