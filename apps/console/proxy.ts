import { NextResponse, type NextRequest } from "next/server";
import { refreshSession } from "@emlynk/auth/next/proxy";

/** Refresh the session; signed-out visitors go to /login. Operator checks happen in pages and actions. */
export async function proxy(request: NextRequest) {
  const session = await refreshSession(request);
  const { pathname } = request.nextUrl;
  if (!session.userId && pathname !== "/login") {
    return session.finalize(NextResponse.redirect(new URL("/login", request.url)));
  }
  return session.finalize(NextResponse.next({ request: { headers: request.headers } }));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|ico|webp)$).*)"],
};
