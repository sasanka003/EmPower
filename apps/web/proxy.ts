import { NextResponse, type NextRequest } from "next/server";
import { refreshSession } from "@emlynk/auth/next/proxy";
import { requestHost, resolveSurface } from "@emlynk/core";

/** Staff paths reachable without a session. */
const PUBLIC_STAFF_PATHS = ["/login", "/forgot", "/auth"];

/**
 * Routing only — never authorization (pages, actions and services do that):
 *   1. map the host to a surface: candidate portals are rewritten to /c/{org}/…
 *   2. refresh the Supabase session cookies
 *   3. send signed-out visitors on staff pages to /login
 * No database lookups here: it runs on every request.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const surface = resolveSurface(requestHost(request.headers));
  const session = await refreshSession(request);

  if (surface.kind === "portal") {
    const url = request.nextUrl.clone();
    url.pathname = `/c/${surface.org}${pathname === "/" ? "" : pathname}`;
    return session.finalize(NextResponse.rewrite(url, { request: { headers: request.headers } }));
  }

  // The portal tree is only reachable through a portal host.
  if (pathname === "/c" || pathname.startsWith("/c/")) {
    return new NextResponse(null, { status: 404 });
  }

  const isPublic = PUBLIC_STAFF_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!session.userId && !isPublic) {
    const login = new URL("/login", request.url);
    if (pathname !== "/") login.searchParams.set("next", `${pathname}${search}`);
    return session.finalize(NextResponse.redirect(login));
  }

  return session.finalize(NextResponse.next({ request: { headers: request.headers } }));
}

export const config = {
  // Skip static assets, and the API routes that carry their own auth (bearer / worker secret).
  matcher: ["/((?!_next/static|_next/image|api/jobs|api/v1|favicon.ico|robots.txt|.*\\.(?:svg|png|ico|webp)$).*)"],
};
