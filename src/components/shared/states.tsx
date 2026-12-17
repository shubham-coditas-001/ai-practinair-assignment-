"use client";

import { CircleAlert, ShieldX, Sparkles, type LucideIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function EmptyState({ title, children, icon }: { title: string; children?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="text-muted-foreground flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center">
      {icon}
      <p className="text-foreground font-medium">{title}</p>
      {children}
    </div>
  );
}

function Notice({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return <Alert><Icon /><AlertTitle>{title}</AlertTitle><AlertDescription>{children}</AlertDescription></Alert>;
}

export function ErrorState({ message = "This could not be loaded.", requestId, onRetry }: { message?: string; requestId?: string; onRetry?: () => void }) {
  return (
    <Notice icon={CircleAlert} title={message}>
      {requestId && <span className="font-mono text-xs">Reference: {requestId}</span>}
      {onRetry && <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>}
    </Notice>
  );
}

export function NotPermitted() {
  return <Notice icon={ShieldX} title="Not permitted">Your role does not allow this page. Ask an Admin if you need access.</Notice>;
}

export function AiDraftBanner({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <div className="space-y-2 rounded-lg border border-dashed p-3">
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs"><Sparkles className="size-3.5" aria-hidden /> AI generated — review before use{note && `. ${note}`}</p>
      {children}
    </div>
  );
}
