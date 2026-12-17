const RULES: [RegExp, string][] = [
  [/\b(?:bearer|basic)\s+[\w.~+/=-]{8,}/gi, "[token]"],
  [/\b(\w+:\/\/)[^\s/@]+@/g, "$1[token]@"],
  // password=..., "api_key": "...", token: ...
  [/([\w-]*(?:password|passwd|secret|token|api[_-]?key|access[_-]?key)["']?\s*[:=]\s*)["']?[^\s"',;&[\]]+["']?/gi, "$1[token]"],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]"],
  [/\beyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?/g, "[token]"],
  [/\b(?:sk|pk|rk|gh[pousr]|github_pat|xox[abpr]|glpat)[-_][\w-]{8,}/g, "[token]"],
  [/\bAKIA[A-Z0-9]{12,}/g, "[token]"],
  // Any other long run that mixes letters and digits.
  [/\b(?=[\w+=-]*[A-Za-z])(?=[\w+=-]*\d)[\w+=-]{24,}/g, "[token]"],
  [/(?<![\w.])\+\d(?:[\s().-]*\d){7,14}(?!\w)/g, "[phone]"],
  [/(?<![\w.])\(?\d{3,5}\)?[\s.-]\d{3,4}[\s.-]\d{3,4}(?!\w)/g, "[phone]"],
  [/(?<![\w.-])\d{10,12}(?!\w)/g, "[phone]"],
];

/** Removes emails, phone numbers and token-like strings before text leaves the system. */
export function redact(text: string): string {
  return RULES.reduce((t, [re, to]) => t.replace(re, to), text);
}
