import type { Metadata } from "next";
import Link from "next/link";
import { SeverityBadge } from "@/components/shared/badges";
import { RelativeTime } from "@/components/shared/time";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { systemCtx } from "@/lib/ctx";
import { formatDateTime } from "@/lib/time";
import { verifyAckToken } from "@/server/notifications/ack-token";
import { getPageView } from "@/server/oncall/service";
import { ConfirmAck } from "./confirm-ack";

export const dynamic = "force-dynamic";
// The URL holds a credential: keep it out of search engines and Referer headers.
export const metadata: Metadata = { title: "Acknowledge page", robots: { index: false }, referrer: "no-referrer" };

/** Public. Opening this page changes nothing, because mail scanners open links (D-11). */
export default async function AckPage({ params }: { params: Promise<{ token: string }> }) {
  const ctx = systemCtx();
  const token = decodeURIComponent((await params).token);
  const t = verifyAckToken(token, ctx.now());
  const view = t.ok ? await getPageView(ctx, t.pageId) : null;
  const user = view && (await ctx.db.user.findUnique({ where: { id: view.page.userId }, select: { timezone: true } }));
  const tz = user?.timezone ?? "UTC";
  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-md">
        {!view ? (
          <>
            <CardHeader>
              <CardTitle><h1>{!t.ok && t.reason === "expired" ? "This link has expired" : "This link is not valid"}</h1></CardTitle>
              <CardDescription>Sign in to respond.</CardDescription>
            </CardHeader>
            <CardContent><Button asChild className="h-11 w-full"><Link href="/">Sign in</Link></Button></CardContent>
          </>
        ) : (
          <>
            <CardHeader>
              <SeverityBadge severity={view.severity} />
              <CardTitle><h1 className="break-words">{view.title}</h1></CardTitle>
              <CardDescription>{view.service && `${view.service} · `}sent <RelativeTime iso={view.page.sentAt.toISOString()} timeZone={tz} /></CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {view.state === "open" && <ConfirmAck pageId={view.page.id} token={token} />}
              {view.state === "acknowledged" && <p role="status">{view.ackedBy ?? "Someone"} acknowledged this{view.ackedAt && ` at ${formatDateTime(view.ackedAt, tz)}`}.</p>}
              {view.state === "cancelled" && <p role="status">This alert has resolved. No action needed.</p>}
              <Button asChild variant="outline" className="h-11 w-full"><Link href={view.link}>{view.link.startsWith("/incidents") ? "Open incident" : "Open alert"}</Link></Button>
            </CardContent>
          </>
        )}
      </Card>
    </main>
  );
}
