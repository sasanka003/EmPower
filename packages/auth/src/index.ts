/**
 * @emlynk/auth — the shared auth contract. This entry is universal (server,
 * browser, React Native): types and pure permission checks only.
 *
 *   @emlynk/auth/server       load an AuthContext from any user-scoped client
 *   @emlynk/auth/next         Next.js binding: cookies, page guards, defineAction
 *   @emlynk/auth/next/proxy   session refresh for proxy.ts
 */
import { AppError } from "@emlynk/core";
import type { ModuleKey, PermissionKey } from "./generated";
import type { Db } from "@emlynk/db";

export type { ModuleKey, PermissionKey } from "./generated";
export { MODULE_KEYS, PERMISSION_KEYS } from "./generated";

export type OrgInfo = {
  id: string;
  slug: string;
  name: string;
  plan: string;
  country: string;
  timeZone: string;
  locale: string;
  brand: Record<string, unknown>;
};

export type MembershipInfo = {
  id: string;
  roleId: string;
  roleKey: string;
  roleName: string;
  fullName: string;
  email: string;
};

/** Plain, serializable access facts for one person in one organization. */
export type AuthData = {
  user: { id: string; email: string };
  org: OrgInfo;
  membership: MembershipInfo;
  permissions: readonly PermissionKey[];
  modules: readonly ModuleKey[];
};

/**
 * What every service function receives first. `db` acts as this person, so
 * RLS applies to everything a service does with it.
 */
export type AuthContext = Omit<AuthData, "permissions" | "modules"> & {
  permissions: ReadonlySet<PermissionKey>;
  modules: ReadonlySet<ModuleKey>;
  db: Db;
};

export function toAuthContext(data: AuthData, db: Db): AuthContext {
  return { ...data, permissions: new Set(data.permissions), modules: new Set(data.modules), db };
}

export function can(ctx: Pick<AuthContext, "permissions">, permission: PermissionKey): boolean {
  return ctx.permissions.has(permission);
}

export function canAny(ctx: Pick<AuthContext, "permissions">, permissions: readonly PermissionKey[]): boolean {
  return permissions.some((p) => ctx.permissions.has(p));
}

export function hasModule(ctx: Pick<AuthContext, "modules">, module: ModuleKey): boolean {
  return ctx.modules.has(module);
}

export function isOwner(ctx: Pick<AuthContext, "membership">): boolean {
  return ctx.membership.roleKey === "owner";
}

/** Service guard: throws AppError("forbidden") unless the caller holds one of the permissions. */
export function requirePermission(ctx: AuthContext, permission: PermissionKey | readonly PermissionKey[]): void {
  const needed = typeof permission === "string" ? [permission] : permission;
  if (!canAny(ctx, needed)) throw AppError.forbidden();
}

/** Service guard: a switched-off module behaves as if it doesn't exist. */
export function requireModule(ctx: AuthContext, module: ModuleKey): void {
  if (!hasModule(ctx, module)) throw AppError.notFound();
}

export function requireOwner(ctx: AuthContext): void {
  if (!isOwner(ctx)) throw AppError.forbidden("Only the Owner can do that.");
}
