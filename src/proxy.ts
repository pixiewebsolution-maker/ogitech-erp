import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Optimistic gate only: it checks that a session cookie exists so anonymous visitors never reach a portal.
// Real validation (session, role, region, 2FA) happens in the server layouts via src/lib/session.ts.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const url = new URL("/login", request.url);
    const next = request.nextUrl.pathname + request.nextUrl.search;
    if (next !== "/") url.searchParams.set("next", next);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|healthz|api/auth|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
