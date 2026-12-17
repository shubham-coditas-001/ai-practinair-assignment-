"use client";

import { Bell, BookText, CheckSquare, CircleAlert, Megaphone, Siren, UserPlus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AckButton } from "@/components/oncall/ack-button";
import { type MyPages, refreshMyPages, useMyPages } from "@/components/oncall/use-my-pages";
import { RelativeTime } from "@/components/shared/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { markReadAction } from "./actions";

const ICONS: [string, LucideIcon][] = [["page", Siren], ["incident.role", UserPlus], ["incident.responder", UserPlus], ["update", Megaphone], ["task", CheckSquare], ["postmortem", BookText], ["alert", Bell]];
const PREFIX: Record<string, string> = {
  page: "Page: ", "incident.role_assigned": "Role assigned: ", "incident.responder_added": "You were added: ", "update.published": "Update: ",
  "update.overdue": "Update overdue: ", "task.assigned": "Task: ", "postmortem.assigned": "Postmortem: ", "postmortem.due_soon": "Postmortem due soon: ",
};

export function BellClient({ initial, timeZone }: { initial: MyPages; timeZone: string }) {
  const { unread, items } = useMyPages(initial);
  const [open, setOpen] = useState(false);
  const seen = useRef(new Set(initial.items.map((i) => i.id)));
  useEffect(() => {
    for (const i of items) {
      if (seen.current.has(i.id)) continue;
      seen.current.add(i.id);
      if (i.type === "page") toast.error(`You are being paged: ${i.title}`);
      else if (i.type === "incident.role_assigned") toast.info(i.title);
    }
  }, [items]);

  async function read(id?: string) {
    const r = await markReadAction({ id });
    if (!r.ok) toast.error(r.message);
    refreshMyPages();
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell />
          {unread > 0 && <Badge className="absolute -top-1 -right-1 h-5 min-w-5 px-1 tabular-nums" aria-hidden>{unread > 9 ? "9+" : unread}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-1rem)] p-0">
        <div className="flex items-center justify-between border-b px-4 py-2">
          <h2 className="font-medium">Notifications</h2>
          <Button variant="ghost" size="sm" disabled={!unread} onClick={() => read()}>Mark all read</Button>
        </div>
        {items.length === 0 ? (
          <p className="text-muted-foreground p-6 text-center text-sm">You&apos;re all caught up.</p>
        ) : (
          <ScrollArea className="h-96">
            <ul className="divide-y">
              {items.map((i) => {
                const Icon = ICONS.find(([k]) => i.type.startsWith(k))?.[1] ?? CircleAlert;
                return (
                  <li key={i.id} className={cn("flex gap-3 px-4 py-3 text-sm", i.needsAck && "bg-muted")}>
                    <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
                    <div className="min-w-0 flex-1 space-y-1">
                      <Link
                        href={i.link} className={cn("block break-words hover:underline", !i.read && "font-medium")}
                        onClick={() => {
                          setOpen(false);
                          if (!i.read) void read(i.id);
                        }}
                      >
                        {PREFIX[i.type]}{i.title}
                      </Link>
                      <p className="text-muted-foreground text-xs">{i.service && `${i.service} · `}<RelativeTime iso={i.createdAt} timeZone={timeZone} /></p>
                      {i.needsAck && i.pageId && <AckButton pageId={i.pageId} />}
                    </div>
                    {!i.read && <span className="bg-primary mt-1.5 size-2 shrink-0 rounded-full"><span className="sr-only">Unread</span></span>}
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  );
}
