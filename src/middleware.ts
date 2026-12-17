import type { NextRequest } from "next/server";
import { rememberPath } from "@/server/auth/middleware";

/** Only records the requested path, so login can return to it. Access is decided in session.ts. */
export function middleware(request: NextRequest) {
  return rememberPath(request);
}
export const config = { matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"] };
