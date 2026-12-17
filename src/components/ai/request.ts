import type { AiDraft } from "@/server/ai/service";

export type AiRequest =
  | { kind: "summary"; incidentId: string }
  | { kind: "update"; incidentId: string; audience: "internal" | "stakeholders" | "public" }
  | { kind: "postmortem"; incidentId: string; section: "summary" | "root_cause" };

const FAILED = "Couldn't create a draft. You can write it yourself or try again.";

/** Asks the server for a draft. The browser never talks to the AI provider. */
export async function requestDraft({ kind, ...body }: AiRequest): Promise<{ ok: true; draft: AiDraft } | { ok: false; message: string }> {
  try {
    const res = await fetch(`/api/ai/${kind}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return { ok: true, draft: (await res.json()) as AiDraft };
    const { error } = (await res.json()) as { error?: { message?: string } };
    return { ok: false, message: (res.status < 500 || res.status === 503) && error?.message ? error.message : FAILED };
  } catch {
    return { ok: false, message: FAILED };
  }
}

export const shortenedNote = (truncated: boolean) => (truncated ? "Based on highlights and recent events only." : undefined);
