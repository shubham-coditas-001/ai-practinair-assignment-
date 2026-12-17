import { userCtx } from "@/lib/ctx";
import { reportableServices } from "@/server/alerts/service";
import { getSessionUser } from "@/server/auth/session";
import { ReportIssueDialog } from "./report-issue-dialog";

/** Owned by MOD-04. Opens the "Report an issue" dialog (FR-4.10). */
export async function ReportIssueButton() {
  const user = await getSessionUser();
  return user ? <ReportIssueDialog services={await reportableServices(userCtx(user))} /> : null;
}
