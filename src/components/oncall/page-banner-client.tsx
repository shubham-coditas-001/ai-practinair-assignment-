"use client";

import { Siren } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { SeverityBadge } from "@/components/shared/badges";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/time";
import type { ActivePage } from "@/server/oncall/service";
import { AckButton } from "./ack-button";
import { escalatePageAction } from "./actions";
import { type MyPages, refreshMyPages, useMyPages } from "./use-my-pages";

function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (now === null) return null;
  const left = new Date(to).getTime() - now;
  return <span className="tabular-nums">{left > 0 ? `Escalates in ${formatDuration(left)}` : "Escalating now"}</span>;
}

function EscalateButton({ page }: { page: ActivePage }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button size="sm" variant="outline" disabled={pending}>Escalate</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Escalate this page?</AlertDialogTitle>
          <AlertDialogDescription>This pages {page.next} now.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() =>
              start(async () => {
                const r = await escalatePageAction({ pageId: page.id });
                if (r.ok) toast.success("Page escalated.");
                else toast.error(r.message);
                refreshMyPages();
                router.refresh();
              })
            }
          >
            Escalate
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function PageBannerClient({ initial }: { initial: MyPages }) {
  const { pages } = useMyPages(initial);
  if (!pages.length) return null;
  return (
    <div className="bg-background sticky top-14 z-10 space-y-2 border-b p-3 max-md:fixed max-md:inset-x-0 max-md:top-auto max-md:bottom-0 max-md:max-h-[60vh] max-md:overflow-y-auto max-md:border-t" role="region" aria-label="Pages waiting for you">
      {pages.map((p) => (
        <Alert key={p.id} variant="destructive" role="alert">
          <Siren />
          <AlertTitle className="line-clamp-none flex flex-wrap items-center gap-2">
            <SeverityBadge severity={p.severity} />
            <Link href={p.link} className="underline-offset-4 hover:underline">{p.title}</Link>
          </AlertTitle>
          <AlertDescription className="flex w-full flex-wrap items-center justify-between gap-3">
            <span>{p.service && `${p.service} · `}<Countdown to={p.escalateAt} /></span>
            <span className="flex gap-2 max-md:w-full max-md:flex-col-reverse">
              <EscalateButton page={p} />
              <AckButton pageId={p.id} className="max-md:h-11" />
            </span>
          </AlertDescription>
        </Alert>
      ))}
    </div>
  );
}
