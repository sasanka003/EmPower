import type { NextRequest, NextResponse } from "next/server";
import { createCookieClient } from "@emlynk/db";
import { getUserFromClaims } from "../server";

type CookieToSet = { name: string; value: string; options?: Parameters<NextResponse["cookies"]["set"]>[2] };

/**
 * Refreshes the Supabase session for proxy.ts and reports whether it is valid.
 * Refreshed cookies are written onto the request (so this render sees them —
 * forward `request.headers` when building the response) and, via `finalize`,
 * onto whatever response the proxy returns (next, rewrite or redirect).
 *
 * Routing only: pages, actions and services still authorize through the AuthContext.
 */
export async function refreshSession(request: NextRequest) {
  const pending: CookieToSet[] = [];
  const headers: Record<string, string> = {};

  const db = createCookieClient({
    getAll: () => request.cookies.getAll(),
    setAll: (toSet, cacheHeaders) => {
      for (const cookie of toSet) {
        request.cookies.set(cookie.name, cookie.value);
        pending.push(cookie);
      }
      Object.assign(headers, cacheHeaders ?? {});
    },
  });

  const user = await getUserFromClaims(db);

  return {
    userId: user?.id ?? null,
    finalize<R extends NextResponse>(response: R): R {
      for (const { name, value, options } of pending) response.cookies.set(name, value, options);
      for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      return response;
    },
  };
}
