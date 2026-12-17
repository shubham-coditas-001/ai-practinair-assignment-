import { NextResponse, type NextRequest } from "next/server";
import { PATH_HEADER } from "./callback-url";

/** Tells Server Components which page was asked for. It makes no access decision; session.ts does. */
export function rememberPath(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}
