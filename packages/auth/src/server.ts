import "server-only";
import { z } from "zod";
import { AppError, logger } from "@emlynk/core";
import type { Db } from "@emlynk/db";
import { MODULE_KEYS, PERMISSION_KEYS, type AuthData, type ModuleKey, type PermissionKey } from "./index";
import { toAppError } from "./db-errors";

export { toAppError, unwrap } from "./db-errors";

const permissionSet = new Set<string>(PERMISSION_KEYS);
const moduleSet = new Set<string>(MODULE_KEYS);

const contextRow = z.object({
  org: z.object({
    id: z.string(),
    slug: z.string(),
    name: z.string(),
    plan: z.string(),
    country: z.string(),
    timeZone: z.string(),
    locale: z.string(),
    brand: z.record(z.string(), z.unknown()),
  }),
  membership: z.object({
    id: z.string(),
    roleId: z.string(),
    roleKey: z.string(),
    roleName: z.string(),
    fullName: z.string(),
    email: z.string(),
  }),
  permissions: z.array(z.string()),
  modules: z.array(z.string()),
});

export type SessionUser = { id: string; email: string };

/** Verifies the session's JWT (locally with asymmetric signing keys) and returns its subject. */
export async function getUserFromClaims(db: Db): Promise<SessionUser | null> {
  const { data } = await db.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "" };
}

export type AuthResolution =
  | { status: "anonymous" }
  | { status: "not_member" }
  | { status: "ok"; data: AuthData };

/**
 * Resolves a person's access to one organization (slug or id) in a single
 * database call: identity.auth_context. Works with any user-scoped client, so
 * web (cookies) and API (bearer token) share it.
 */
export async function resolveAuth(db: Db, org: string): Promise<AuthResolution> {
  const user = await getUserFromClaims(db);
  if (!user) return { status: "anonymous" };

  const { data, error } = await db.schema("identity").rpc("auth_context", { p_org: org });
  if (error) throw toAppError(error);
  if (!data) return { status: "not_member" };

  const row = contextRow.parse(data);
  return {
    status: "ok",
    data: {
      user,
      org: row.org,
      membership: row.membership,
      // Keys unknown to this build (deploy skew) are ignored rather than trusted.
      permissions: row.permissions.filter((p): p is PermissionKey => permissionSet.has(p)),
      modules: row.modules.filter((m): m is ModuleKey => moduleSet.has(m)),
    },
  };
}

/**
 * Records who did what in the org's audit log. Runs as the caller (RLS: own
 * org, own actor id). A failed audit write is logged, never shown to the user:
 * the change it describes has already happened.
 */
export async function audit(
  ctx: { db: Db; org: { id: string }; user: { id: string } },
  entry: { action: string; entity: string; entityId?: string; data?: Record<string, unknown> },
): Promise<void> {
  const { error } = await ctx.db
    .schema("identity")
    .from("audit_log")
    .insert({
      organization_id: ctx.org.id,
      actor_id: ctx.user.id,
      action: entry.action,
      entity: entry.entity,
      entity_id: entry.entityId ?? null,
      data: (entry.data ?? {}) as never,
    });
  if (error) logger.error("audit write failed", { action: entry.action, orgId: ctx.org.id, code: error.code });
}

/** For transports that only accept members (API, actions). */
export async function requireAuthData(db: Db, org: string): Promise<AuthData> {
  const result = await resolveAuth(db, org);
  if (result.status === "anonymous") throw AppError.unauthenticated();
  if (result.status === "not_member") throw AppError.notFound();
  return result.data;
}
