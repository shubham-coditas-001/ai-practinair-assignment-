"use client";

import { ArrowDownUp, Download, MoreHorizontal, Star } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/states";
import { RelativeTime } from "@/components/shared/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { EventGroup } from "@/server/timeline/describe";
import type { TimelineEntry } from "@/server/timeline/service";
import { addNote, editNote, exportTimeline, setHighlighted } from "./actions";
import { EventIcon } from "./event-icon";

const FILTERS: { value: string; label: string; groups?: EventGroup[] }[] = [
  { value: "all", label: "All" },
  { value: "highlights", label: "Highlights" },
  { value: "alerts", label: "Alerts", groups: ["alert", "page"] },
  { value: "people", label: "People", groups: ["people", "page"] },
  { value: "work", label: "Work", groups: ["work"] },
  { value: "comms", label: "Comms", groups: ["comms"] },
  { value: "notes", label: "Notes", groups: ["note"] },
];
const ORDER_KEY = "timeline.newestFirst";
const LINK = "h-auto p-0 text-xs underline";

export function TimelineView({ incidentId, events, me, timeZone, canWrite }: {
  incidentId: string; events: TimelineEntry[]; me: string; timeZone: string; canWrite: boolean;
}) {
  const [filter, setFilter] = useState("all");
  const [newestFirst, setNewestFirst] = useState(false);
  useEffect(() => setNewestFirst(localStorage.getItem(ORDER_KEY) === "1"), []);
  const flip = () => {
    localStorage.setItem(ORDER_KEY, newestFirst ? "0" : "1");
    setNewestFirst(!newestFirst);
  };

  const groups = FILTERS.find((f) => f.value === filter)?.groups;
  const shown = events.filter((e) => (filter === "highlights" ? e.highlighted : !groups || groups.includes(e.group)));
  if (newestFirst) shown.reverse();
  const dayName = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone });
  const days: { day: string; items: TimelineEntry[] }[] = [];
  for (const e of shown) {
    const day = dayName.format(new Date(e.occurredAt));
    if (days.at(-1)?.day !== day) days.push({ day, items: [] });
    days.at(-1)!.items.push(e);
  }

  const download = async () => {
    const r = await exportTimeline({ incidentId });
    if (!r.ok) return void toast.error(r.message);
    const url = URL.createObjectURL(new Blob([r.data.markdown], { type: "text/markdown" }));
    Object.assign(document.createElement("a"), { href: url, download: r.data.filename }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {canWrite && <NoteForm incidentId={incidentId} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          type="single" variant="outline" size="sm" value={filter} onValueChange={(v) => v && setFilter(v)}
          aria-label="Filter the timeline" className="flex-wrap"
        >
          {FILTERS.map((f) => <ToggleGroupItem key={f.value} value={f.value}>{f.label}</ToggleGroupItem>)}
        </ToggleGroup>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={flip}><ArrowDownUp aria-hidden /> {newestFirst ? "Newest first" : "Oldest first"}</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Timeline options"><MoreHorizontal aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={download}><Download aria-hidden /> Export Markdown</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {shown.length === 0 && <EmptyState title={events.length ? "No entries match this filter." : "Nothing has happened yet."} />}
      {days.map(({ day, items }) => (
        <section key={day} aria-label={day}>
          <h3 className="text-muted-foreground py-2 text-sm font-medium">{day}</h3>
          <ol className="border-l">
            {items.map((e) => <Entry key={e.id} event={e} mine={canWrite && e.actorId === me} canWrite={canWrite} timeZone={timeZone} />)}
          </ol>
        </section>
      ))}
    </div>
  );
}

function NoteForm({ incidentId }: { incidentId: string }) {
  const [text, setText] = useState("");
  const [when, setWhen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-2 rounded-lg border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addNote({ incidentId, text, occurredAt: when ? new Date(when) : undefined });
          if (!r.ok) return setError(Object.values(r.fields ?? {})[0] ?? r.message);
          setText("");
          setWhen(null);
          setError(null);
          toast.success("Note added");
        });
      }}
    >
      <Label htmlFor="note-text">Add a note</Label>
      <Textarea id="note-text" required rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="What did you see or do?" aria-invalid={!!error} />
      {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {when === null ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setWhen("")}>Set a different time</Button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="note-time" className="text-xs">When it happened (device time)</Label>
            <Input id="note-time" type="datetime-local" required className="w-auto" value={when} onChange={(e) => setWhen(e.target.value)} />
            <Button type="button" variant="ghost" size="sm" onClick={() => setWhen(null)}>Use now</Button>
          </div>
        )}
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Adding…" : "Add note"}</Button>
      </div>
    </form>
  );
}

function Entry({ event: e, mine, canWrite, timeZone }: { event: TimelineEntry; mine: boolean; canWrite: boolean; timeZone: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const time = new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone }).format(new Date(e.occurredAt));
  const star = () =>
    start(async () => {
      const r = await setHighlighted({ eventId: e.id, highlighted: !e.highlighted });
      if (!r.ok) toast.error(r.message);
    });
  const save = () =>
    start(async () => {
      const r = await editNote({ eventId: e.id, text: draft ?? "" });
      if (!r.ok) return void toast.error(Object.values(r.fields ?? {})[0] ?? r.message);
      setDraft(null);
      toast.success("Note saved");
    });
  return (
    <li id={`event-${e.id}`} className={cn("target:ring-ring flex scroll-mt-32 gap-3 px-4 py-2 text-sm target:ring-2", e.note !== null && "bg-muted rounded-r-md")}>
      <span className="text-muted-foreground w-12 shrink-0 tabular-nums">{time}</span>
      <EventIcon group={e.group} />
      <div className="min-w-0 flex-1 space-y-1">
        {draft === null ? <LongText text={e.text} /> : (
          <div className="space-y-2">
            <Textarea aria-label="Edit note" value={draft} onChange={(ev) => setDraft(ev.target.value)} />
            <div className="flex gap-2">
              <Button size="xs" onClick={save} disabled={pending}>Save</Button>
              <Button size="xs" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
            </div>
          </div>
        )}
        <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
          <RelativeTime iso={e.occurredAt} timeZone={timeZone} />
          {e.addedLater && <Badge variant="outline">added later</Badge>}
          {e.revisions.length > 0 && (
            <Popover>
              <PopoverTrigger asChild><Button variant="link" className={LINK} aria-label="Edited. Show earlier versions">edited</Button></PopoverTrigger>
              <PopoverContent className="max-h-72 space-y-3 overflow-y-auto text-sm">
                <p className="font-medium">Earlier versions</p>
                {e.revisions.map((r) => (
                  <div key={r.editedAt}>
                    <p className="text-muted-foreground text-xs">Replaced {formatDateTime(new Date(r.editedAt), timeZone)}</p>
                    <p className="break-words whitespace-pre-wrap">{r.text}</p>
                  </div>
                ))}
              </PopoverContent>
            </Popover>
          )}
          {mine && e.note !== null && draft === null && <Button variant="link" className={LINK} onClick={() => setDraft(e.note)}>Edit</Button>}
        </div>
      </div>
      {canWrite && (
        <Button variant="ghost" size="icon-xs" onClick={star} disabled={pending} aria-pressed={e.highlighted} aria-label="Highlight this entry">
          <Star className={cn(e.highlighted && "fill-current")} aria-hidden />
        </Button>
      )}
      {!canWrite && e.highlighted && <Star className="size-3.5 fill-current" aria-label="Highlighted" />}
    </li>
  );
}

/** Collapses after four lines. */
function LongText({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const p = ref.current;
    if (p && !open) setLong(p.scrollHeight > p.clientHeight + 1);
  }, [text, open]);
  return (
    <>
      <p ref={ref} className={cn("break-words whitespace-pre-wrap", !open && "line-clamp-4")}>{text}</p>
      {long && <Button variant="link" className={LINK} onClick={() => setOpen(!open)}>{open ? "Show less" : "Show more"}</Button>}
    </>
  );
}
