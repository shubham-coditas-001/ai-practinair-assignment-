import { can } from "@/server/auth/permissions";
import { getSessionUser } from "@/server/auth/session";
import { DeclareDialog, type AlertPrefill } from "./declare-dialog";

/** Owned by MOD-06. Opens the declare dialog; can be pre-filled from an alert. */
export async function DeclareButton({ alert, size = "default" }: { alert?: AlertPrefill; size?: "sm" | "default" }) {
  const user = await getSessionUser();
  return can(user, "respond") ? <DeclareDialog alert={alert} size={size} /> : null;
}
