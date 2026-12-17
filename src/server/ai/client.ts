import "server-only";
import { z } from "zod";
import { DomainError } from "@/lib/errors";

const API_URL = "https://api.anthropic.com/v1/messages";
const TIMEOUT_MS = 30_000;

const responseSchema = z.looseObject({
  content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })),
  stop_reason: z.string().nullish(),
  usage: z.looseObject({ input_tokens: z.number().optional(), output_tokens: z.number().optional() }).optional(),
});
export type ClaudeResult = { text: string; inputTokens?: number; outputTokens?: number; cutOff: boolean };

export class AiUnavailableError extends DomainError {
  /** reason is stored and logged; it never contains provider text. */
  constructor(readonly reason: string) {
    super("ai_unavailable", 503, "Couldn't create a draft. You can write it yourself or try again.");
  }
}

/** One request without tools. Retries once on a network error, 429 or 5xx, all within one 30 s budget. */
export async function callClaude(i: { apiKey: string; model: string; system: string; prompt: string }): Promise<ClaudeResult> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const init: RequestInit = {
    method: "POST",
    signal,
    headers: { "content-type": "application/json", "x-api-key": i.apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: i.model,
      // Covers thinking as well as the answer.
      max_tokens: 8000,
      output_config: { effort: "low" },
      system: i.system,
      messages: [{ role: "user", content: i.prompt }],
    }),
  };
  for (let attempt = 1; ; attempt++) {
    let reason: string;
    try {
      const res = await fetch(API_URL, init);
      if (res.ok) return read(await res.json());
      reason = `http_${res.status}`;
      await res.body?.cancel();
      if (res.status !== 429 && res.status < 500) throw new AiUnavailableError(reason);
    } catch (e) {
      if (e instanceof AiUnavailableError) throw e;
      const timedOut = signal.aborted || (e instanceof Error && e.name === "TimeoutError");
      if (timedOut) throw new AiUnavailableError("timeout");
      reason = "network";
    }
    if (attempt === 2) throw new AiUnavailableError(reason);
    await new Promise((r) => setTimeout(r, 500));
  }
}

function read(json: unknown): ClaudeResult {
  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) throw new AiUnavailableError("bad_response");
  const r = parsed.data;
  if (r.stop_reason === "refusal") throw new AiUnavailableError("refusal");
  const text = r.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
  if (!text) throw new AiUnavailableError("empty");
  return { text, inputTokens: r.usage?.input_tokens, outputTokens: r.usage?.output_tokens, cutOff: r.stop_reason === "max_tokens" };
}
