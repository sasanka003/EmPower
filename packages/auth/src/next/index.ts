import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cacheLife, refresh, updateTag } from "next/cache";
import type { z } from "zod";
import { AppError, formDataToObject, logger, parseInput, toActionError, type ActionResult, type Mutation } from "@emlynk/core";
import { createCookieClient, type Db } from "@emlynk/db";
import { canAny, hasModule, toAuthContext, type AuthContext, type AuthData, type ModuleKey, type PermissionKey } from "../index";
import { getUserFromClaims, resolveAuth, type AuthResolution, type SessionUser } from "../server";

/**
 * Supabase clients read the clock as they load the session (token expiry), so
 * one may only be created where Next.js allows request-time values:
 *
 *   - inside a 'use cache: private' scope (session and access lookups below,
 *     which therefore stay prefetchable), via `sessionClient()`, or
 *   - after `connection()`, which is what `getDb()` does: data reads and
 *     writes always run at request time.
 *
 * Server Components can't write cookies; proxy.ts refreshes the session
 * before rendering, so a failed write here is safe to ignore.
 */
async function sessionClient(): Promise<Db> {
  const store = await cookies();
  return createCookieClient({
    getAll: () => store.getAll(),
    setAll: (toSet) => {
      try {
        for (const { name, value, options } of toSet) store.set(name, value, options);
      } catch {
        // read-only in Server Components
      }
    },
  });
}

/** A Supabase client for this request, acting as the signed-in person. Request-time only. */
export const getDb = cache(async (): Promise<Db> => {
  await connection();
  return sessionClient();
});

/** The signed-in user, verified (not just decoded), cached privately in the browser. */
async function loadSessionUser(): Promise<SessionUser | null> {
  "use cache: private";
  cacheLife("minutes");
  return getUserFromClaims(await sessionClient());
}

/** The signed-in user, or null. */
export const getSessionUser = cache(loadSessionUser);

/**
 * Access facts, cached privately in the browser so authenticated navigations
 * can be prefetched (never stored on the server). Every action and data read
 * re-checks on the server, so a stale copy can only show a stale menu item.
 */
async function loadAuth(org: string): Promise<AuthResolution> {
  "use cache: private";
  cacheLife("minutes");
  return resolveAuth(await sessionClient(), org);
}

/** Once per request: the caller's access to one organization, or why not. */
export const getAuth = cache(async (org: string): Promise<AuthResolution> => loadAuth(org));

/** The full context with a request-bound client, or null if not an active member. */
export const getAuthContext = cache(async (org: string): Promise<AuthContext | null> => {
  const auth = await getAuth(org);
  return auth.status === "ok" ? toAuthContext(auth.data, await getDb()) : null;
});

// ---------------------------------------------------------------------------
// Page guards: redirect or 404 instead of throwing.
// ---------------------------------------------------------------------------

export function loginPath(next?: string): string {
  return next ? `/login?next=${encodeURIComponent(next)}` : "/login";
}

/** For pages: signed in, or off to the login page. */
export async function requireSessionUser(next?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(loginPath(next));
  return user;
}

/**
 * For pages under /[org]: an active member, or the login page (anonymous) or
 * a 404 (not a member — never reveal that an org exists).
 */
export async function requireOrgContext(org: string): Promise<AuthContext> {
  const auth = await getAuth(org);
  if (auth.status === "anonymous") redirect(loginPath(`/${org}`));
  if (auth.status === "not_member") notFound();
  return toAuthContext(auth.data, await getDb());
}

/** For pages: holds one of the permissions, or back to the org home with a notice. */
export async function requirePagePermission(org: string, permission: PermissionKey | readonly PermissionKey[]): Promise<AuthContext> {
  const ctx = await requireOrgContext(org);
  const needed = typeof permission === "string" ? [permission] : permission;
  if (!canAny(ctx, needed)) redirect(`/${ctx.org.slug}?denied=1`);
  return ctx;
}

/** For pages: the module is switched on for this org, or a 404. */
export async function requirePageModule(org: string, module: ModuleKey): Promise<AuthContext> {
  const ctx = await requireOrgContext(org);
  if (!hasModule(ctx, module)) notFound();
  return ctx;
}

// ---------------------------------------------------------------------------
// Server Actions
// ---------------------------------------------------------------------------

/**
 * Wraps a service call as a Server Action:
 *   1. resolves the caller's AuthContext for `org` (fresh, never cached),
 *   2. validates input with the schema (FormData or a plain object),
 *   3. runs the service, which authorizes itself,
 *   4. invalidates the tags the service returned and refreshes the page,
 *   5. returns a serializable ActionResult; unexpected errors are logged, not leaked.
 *
 *   export const inviteMember = defineAction(inviteInput, (ctx, input) => invite(ctx, input));
 *   // client: await inviteMember(orgSlug, formData)
 */
export function defineAction<S extends z.ZodType, R>(
  schema: S,
  run: (ctx: AuthContext, input: z.output<S>) => Promise<Mutation<R>>,
): (org: string, input: z.input<S> | FormData) => Promise<ActionResult<R>> {
  return async (org, rawInput) => {
    try {
      const auth = await resolveAuth(await getDb(), org);
      if (auth.status === "anonymous") throw AppError.unauthenticated();
      if (auth.status === "not_member") throw AppError.notFound();
      const ctx = toAuthContext(auth.data as AuthData, await getDb());

      const input = parseInput(schema, rawInput instanceof FormData ? formDataToObject(rawInput) : rawInput);
      const result = await run(ctx, input);
      for (const tag of result.tags) updateTag(tag);
      refresh();
      return { ok: true, data: result.data };
    } catch (error) {
      if (!(error instanceof AppError) || error.code === "internal") {
        logger.error("action failed", { org, error: error instanceof AppError ? (error.cause ?? error) : error });
      }
      return toActionError(error);
    }
  };
}
