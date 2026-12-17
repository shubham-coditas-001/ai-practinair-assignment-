import type { Audience, IncidentStatus } from "@prisma/client";

/** Pure, so the composer and the server share one definition. */
export type TemplateVars = { service?: string; impact?: string; next_update?: string };
export type Template = { id: string; name: string; status: IncidentStatus; audience: Audience | null; body: string };

const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g;

/** Names of placeholders still in the text, known or not. */
export const placeholdersIn = (text: string): string[] => [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1] || "empty"))];

/** Fills known values. Missing or unknown placeholders stay in the text and are listed. */
export function renderTemplate(body: string, vars: TemplateVars): { text: string; missing: string[] } {
  const values = new Map(Object.entries(vars));
  const missing = new Set<string>();
  const text = body.replace(PLACEHOLDER, (raw, name: string) => {
    const value = values.get(name)?.trim();
    if (!value) missing.add(name || "empty");
    return value || raw;
  });
  return { text, missing: [...missing] };
}

/** Used for any status that has no stored template. */
export const STARTER_TEMPLATES: Template[] = (
  [
    ["investigating", "Investigating", "We are investigating a problem with **{{service}}**.\n\nImpact: {{impact}}\n\nNext update: {{next_update}}."],
    ["identified", "Identified", "We have found the cause of the problem with **{{service}}** and are working on a fix.\n\nImpact: {{impact}}\n\nNext update: {{next_update}}."],
    ["monitoring", "Monitoring", "A fix is in place for **{{service}}** and we are watching the results.\n\nImpact: {{impact}}\n\nNext update: {{next_update}}."],
    ["resolved", "Resolved", "The problem with **{{service}}** is resolved.\n\nImpact: {{impact}}\n\nWe are sorry for the disruption."],
  ] as const
).map(([status, name, body]) => ({ id: `starter-${status}`, status, name, body, audience: null }));
