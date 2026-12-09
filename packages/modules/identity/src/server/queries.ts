import "server-only";
import { decodeCursor, toPage, type Page } from "@emlynk/core";
import type { AuthContext } from "@emlynk/auth";
import { unwrap } from "@emlynk/auth/server";
import type { MemberStatus } from "../domain";

export type Role = { id: string; key: string; name: string; description: string; permissions: string[]; isSystem: boolean };
export type Member = {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  status: MemberStatus;
  createdAt: string;
  role: { id: string; key: string; name: string };
};

const ROLE_COLUMNS = "id, key, name, description, permissions, is_system";

export async function listRoles(ctx: AuthContext): Promise<Role[]> {
  const rows = unwrap(
    await ctx.db.schema("identity").from("roles").select(ROLE_COLUMNS).eq("organization_id", ctx.org.id).order("is_system", { ascending: false }).order("name"),
  );
  return rows.map(toRole);
}

export async function getRole(ctx: AuthContext, id: string): Promise<Role | null> {
  const row = unwrap(await ctx.db.schema("identity").from("roles").select(ROLE_COLUMNS).eq("organization_id", ctx.org.id).eq("id", id).maybeSingle());
  return row ? toRole(row) : null;
}

/** Newest first, keyset-paginated. */
export async function listMembers(ctx: AuthContext, input: { cursor?: string; limit: number; status?: MemberStatus }): Promise<Page<Member>> {
  let query = ctx.db
    .schema("identity")
    .from("memberships")
    .select("id, user_id, email, full_name, status, created_at, role:roles!inner(id, key, name)")
    .eq("organization_id", ctx.org.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  if (input.status) query = query.eq("status", input.status);
  const after = decodeCursor(input.cursor);
  if (after) query = query.or(`created_at.lt.${after.sort},and(created_at.eq.${after.sort},id.lt.${after.id})`);

  const rows = unwrap(await query).map(
    (m): Member => ({
      id: m.id,
      userId: m.user_id,
      email: m.email,
      fullName: m.full_name,
      status: m.status as MemberStatus,
      createdAt: m.created_at,
      role: m.role,
    }),
  );
  return toPage(rows, input.limit, (m) => ({ sort: m.createdAt, id: m.id }));
}

export async function getMember(ctx: AuthContext, membershipId: string) {
  return unwrap(
    await ctx.db
      .schema("identity")
      .from("memberships")
      .select("id, user_id, email, status, role:roles!inner(id, key, permissions)")
      .eq("organization_id", ctx.org.id)
      .eq("id", membershipId)
      .maybeSingle(),
  );
}

export type AuditEntry = { id: number; action: string; entity: string; entityId: string | null; actorName: string; createdAt: string; data: unknown };

export async function listAudit(ctx: AuthContext, input: { cursor?: string; limit: number }): Promise<Page<AuditEntry>> {
  let query = ctx.db
    .schema("identity")
    .from("audit_log")
    .select("id, action, entity, entity_id, actor_id, data, created_at")
    .eq("organization_id", ctx.org.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  const after = decodeCursor(input.cursor);
  if (after) query = query.or(`created_at.lt.${after.sort},and(created_at.eq.${after.sort},id.lt.${after.id})`);
  const rows = unwrap(await query);

  // Names of the people who acted, in one query.
  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter((id): id is string => Boolean(id)))];
  const names = new Map<string, string>();
  if (actorIds.length) {
    const members = unwrap(
      await ctx.db.schema("identity").from("memberships").select("user_id, full_name, email").eq("organization_id", ctx.org.id).in("user_id", actorIds),
    );
    for (const m of members) names.set(m.user_id, m.full_name || m.email);
  }

  return toPage(
    rows.map((r) => ({
      id: r.id,
      action: r.action,
      entity: r.entity,
      entityId: r.entity_id,
      actorName: r.actor_id ? (names.get(r.actor_id) ?? "Former member") : "System",
      createdAt: r.created_at,
      data: r.data,
    })),
    input.limit,
    (r) => ({ sort: r.createdAt, id: String(r.id) }),
  );
}

function toRole(r: { id: string; key: string; name: string; description: string; permissions: string[]; is_system: boolean }): Role {
  return { id: r.id, key: r.key, name: r.name, description: r.description, permissions: r.permissions, isSystem: r.is_system };
}

/** Members' names by user id (for "who did this" in other modules' timelines). Falls back to their email. */
export async function memberNames(ctx: AuthContext, userIds: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (!ids.length) return new Map();
  const rows = unwrap(await ctx.db.schema("identity").from("memberships").select("user_id, full_name, email").eq("organization_id", ctx.org.id).in("user_id", ids));
  return new Map(rows.filter((r) => r.user_id).map((r) => [r.user_id!, r.full_name || r.email]));
}
