"use client";

import type { Audience, IncidentStatus } from "@prisma/client";
import { Globe, Sparkles } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { requestDraft, shortenedNote } from "@/components/ai/request";
import { Markdown } from "@/components/shared/markdown";
import { AiDraftBanner } from "@/components/shared/states";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { placeholdersIn, renderTemplate, type Template, type TemplateVars } from "@/server/comms/templates";
import { publishUpdateAction } from "./actions";

const AUDIENCES: { value: Audience; label: string; button: string }[] = [
  { value: "internal", label: "Internal", button: "Publish to responders" },
  { value: "stakeholders", label: "Stakeholders", button: "Publish to stakeholders" },
  { value: "public", label: "Public", button: "Publish publicly" },
];
type OpenStatus = Exclude<IncidentStatus, "resolved">;
const NO_CHANGE = "none";

type Props = {
  incidentId: string;
  status: IncidentStatus;
  templates: Template[];
  vars: Record<Audience, TemplateVars>;
  recipients: Record<Audience, number>;
  nextStatuses: OpenStatus[];
  aiEnabled: boolean;
};
type Ai = { text: string; reviewed: boolean; truncated: boolean };
type Saved = { body: string; audience: Audience; ai: Ai | null };

export function UpdateComposer({ incidentId, status, templates, vars, recipients, nextStatuses, aiEnabled }: Props) {
  const usable = (a: Audience) => templates.filter((t) => !t.audience || t.audience === a);
  const fill = (templateId: string, a: Audience) => {
    const t = usable(a).find((x) => x.id === templateId);
    return t ? renderTemplate(t.body, vars[a]).text : "";
  };
  const defaultTemplate = (a: Audience) => usable(a).find((t) => t.status === status)?.id ?? "";

  const [audience, setAudience] = useState<Audience>("stakeholders");
  const [templateId, setTemplateId] = useState(() => defaultTemplate("stakeholders"));
  const [body, setBody] = useState(() => fill(templateId, "stakeholders"));
  /** Text we put there ourselves, so replacing it loses nothing. */
  const [untouched, setUntouched] = useState(body);
  const [changeTo, setChangeTo] = useState<OpenStatus | typeof NO_CHANGE>(NO_CHANGE);
  const [preview, setPreview] = useState(false);
  const [ai, setAi] = useState<Ai | null>(null);
  const [offer, setOffer] = useState<{ text: string; template?: string; ai?: Ai } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const [publishing, startPublish] = useTransition();
  const [drafting, startDraft] = useTransition();

  // Drafts survive a reload. Only the text a person wrote or accepted is kept.
  const storageKey = `incidenthub:update:${incidentId}`;
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as Saved | null;
      if (saved?.body) {
        setBody(saved.body);
        setAudience(saved.audience);
        setAi(saved.ai);
      }
    } catch {
      // Unreadable or blocked storage: start fresh.
    }
    setLoaded(true);
  }, [storageKey]);
  useEffect(() => {
    if (!loaded) return;
    try {
      if (!body.trim() || body === untouched) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify({ body, audience, ai } satisfies Saved));
    } catch {
      // Saving a draft is optional.
    }
  }, [loaded, storageKey, body, untouched, audience, ai]);

  const missing = placeholdersIn(body);
  const hasOwnText = !!body.trim() && body !== untouched;
  // Ready once the person has edited the draft or ticked the box.
  const needsReview = !!ai && !ai.reviewed && body.includes(ai.text);
  const canPublish = !!body.trim() && !missing.length && !needsReview && !publishing && !drafting;
  const chosen = AUDIENCES.find((a) => a.value === audience)!;

  const applyTemplate = (text: string, template: string) => {
    setTemplateId(template);
    setBody(text);
    setUntouched(text);
    setAi(null);
  };
  const pickTemplate = (template: string) => {
    const text = fill(template, audience);
    if (hasOwnText) setOffer({ text, template });
    else applyTemplate(text, template);
  };
  const pickAudience = (next: Audience) => {
    setAudience(next);
    if (hasOwnText) return;
    const template = usable(next).some((t) => t.id === templateId) ? templateId : defaultTemplate(next);
    applyTemplate(fill(template, next), template);
  };
  const draft = () =>
    startDraft(async () => {
      const r = await requestDraft({ kind: "update", incidentId, audience });
      if (!r.ok) return void toast.error(r.message);
      const next = { text: r.draft.text, reviewed: false, truncated: r.draft.truncated };
      if (hasOwnText) return setOffer({ text: next.text, ai: next });
      setBody(next.text);
      setAi(next);
    });
  const accept = (mode: "replace" | "below") => {
    if (!offer) return;
    if (offer.template) applyTemplate(offer.text, offer.template);
    else {
      setBody(mode === "replace" ? offer.text : `${body.trimEnd()}\n\n${offer.text}`);
      setAi(offer.ai ?? null);
    }
    setOffer(null);
  };
  const publish = () =>
    startPublish(async () => {
      setError(undefined);
      const r = await publishUpdateAction({
        incidentId, audience, body, aiGenerated: !!ai, changeStatusTo: changeTo === NO_CHANGE ? undefined : changeTo,
      });
      if (!r.ok) return setError(r.fields?.body ?? r.message);
      toast.success("Update published.");
      setBody("");
      setUntouched("");
      setTemplateId("");
      setAi(null);
      setChangeTo(NO_CHANGE);
      setPreview(false);
    });

  return (
    <section aria-label="Write an update" className={cn("space-y-4 rounded-lg border p-4", audience === "public" && "border-sev2 border-2")}>
      <div className="flex flex-wrap items-center gap-3">
        <ToggleGroup
          type="single" variant="outline" aria-label="Audience" value={audience} disabled={drafting}
          onValueChange={(v) => v && pickAudience(v as Audience)}
        >
          {AUDIENCES.map((a) => <ToggleGroupItem key={a.value} value={a.value} className="px-3">{a.label}</ToggleGroupItem>)}
        </ToggleGroup>
        <p className="text-muted-foreground text-sm" aria-live="polite">
          Goes to {recipients[audience]} {recipients[audience] === 1 ? "subscriber" : "subscribers"}
        </p>
      </div>
      {audience === "public" && (
        <p className="flex items-center gap-2 text-sm font-medium"><Globe className="size-4" aria-hidden /> Visible to anyone on the internet</p>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="update-template">Template</Label>
          <Select value={templateId} onValueChange={pickTemplate} disabled={drafting}>
            <SelectTrigger id="update-template" className="w-56"><SelectValue placeholder="Choose a template" /></SelectTrigger>
            <SelectContent>{usable(audience).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {aiEnabled && (
          <Button type="button" variant="outline" onClick={draft} disabled={drafting || publishing}>
            <Sparkles aria-hidden /> {drafting ? "Drafting…" : "Draft with AI"}
          </Button>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="update-body">Update</Label>
          <Button type="button" variant="ghost" size="sm" aria-pressed={preview} onClick={() => setPreview(!preview)}>
            {preview ? "Edit" : "Preview"}
          </Button>
        </div>
        {preview ? (
          <div className="min-h-32 rounded-md border p-3"><Markdown>{body || "Nothing to preview."}</Markdown></div>
        ) : (
          <Textarea
            id="update-body" rows={7} maxLength={5000} value={body} disabled={drafting}
            aria-invalid={!!error || undefined} aria-describedby="update-help"
            onChange={(e) => { setBody(e.target.value); setError(undefined); }}
          />
        )}
        <div id="update-help" className="space-y-1 text-sm">
          {missing.length > 0 && (
            <p>Still to fill in: {missing.map((m) => <mark key={m} className="bg-accent text-accent-foreground mr-1 rounded px-1 font-mono text-xs">{`{{${m}}}`}</mark>)}</p>
          )}
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </div>
      </div>

      {ai && (
        <AiDraftBanner note={shortenedNote(ai.truncated)}>
          {needsReview ? (
            <div className="flex items-center gap-2">
              <Checkbox id="update-reviewed" checked={ai.reviewed} onCheckedChange={(v) => setAi({ ...ai, reviewed: v === true })} />
              <Label htmlFor="update-reviewed">I have reviewed this</Label>
            </div>
          ) : (
            <p className="text-sm">Reviewed by you. It is published under your name.</p>
          )}
        </AiDraftBanner>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        {nextStatuses.length > 0 ? (
          <div className="space-y-1.5">
            <Label htmlFor="update-status">Also change status to</Label>
            <Select value={changeTo} onValueChange={(v) => setChangeTo(v as typeof changeTo)}>
              <SelectTrigger id="update-status" className="w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CHANGE}>No change</SelectItem>
                {nextStatuses.map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ) : <span />}
        <Button onClick={() => (audience === "public" ? setConfirming(true) : publish())} disabled={!canPublish}>
          {publishing ? "Publishing…" : chosen.button}
        </Button>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Publish this publicly?</AlertDialogTitle>
            <AlertDialogDescription>Anyone on the internet can read it. A published update cannot be edited or deleted.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="max-h-64 overflow-y-auto rounded-md border p-3"><Markdown>{body}</Markdown></div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={publish}>Publish publicly</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!offer} onOpenChange={(open) => !open && setOffer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace your text?</AlertDialogTitle>
            <AlertDialogDescription>The box already has text that you wrote.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep mine</AlertDialogCancel>
            {offer?.ai && <AlertDialogAction variant="outline" onClick={() => accept("below")}>Insert below</AlertDialogAction>}
            <AlertDialogAction onClick={() => accept("replace")}>Replace</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
