/** Set by the middleware, so a redirect to /login can remember the page that was asked for. */
export const PATH_HEADER = "x-incidenthub-path";

/** Returns a same-origin path, or "/" for anything else. Prevents open redirects after sign-in. */
export function safeCallbackUrl(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.length > 2000) return "/";
  if (/^\/[\\/]/.test(value) || /[\u0000-\u001f\\]/.test(value)) return "/";
  try {
    const url = new URL(value, "http://internal.invalid");
    const path = url.pathname + url.search + url.hash;
    if (url.origin !== "http://internal.invalid" || path.startsWith("//")) return "/";
    if (url.pathname === "/login" || url.pathname === "/change-password" || url.pathname.startsWith("/api/")) return "/";
    return path;
  } catch {
    return "/";
  }
}

/** "/login" or "/change-password", with the page to return to. */
export function withCallback(page: string, from: string | null): string {
  const target = safeCallbackUrl(from);
  return target === "/" ? page : `${page}?callbackUrl=${encodeURIComponent(target)}`;
}
