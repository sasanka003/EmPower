import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { AppError, decodeCursor, toPage, type Page } from "@emlynk/core";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import type { z } from "zod";
import type { createOrgInput } from "../../domain";

/**
 * Platform system code: runs with the service role, for the console (after
 * requireOperator) and for cached reference data. Never call from a page or
 * action without an operator check.
 */

export type CatalogueModule = { key: string; name: string; description: string; tier: "kernel" | "optional"; dependsOn: string[] };
export type CataloguePermission = { key: string; module: string; label: string; description: string; implies: string[] };
export type Catalogue = { modules: CatalogueModule[]; permissions: CataloguePermission[] };

/** The module + permission catalogue. Global, not sensitive, changes only on deploy. */
export async function loadCatalogue(): Promise<Catalogue> {
  "use cache";
  cacheLife("hours");
  cacheTag("platform:catalogue");
  const db = createServiceClient().schema("platform");
  const [modules, permissions] = await Promise.all([
    db.from("modules").select("key, name, description, tier, depends_on").order("key"),
    db.from("permission_catalogue").select("key, module_key, label, description, implies, position").order("position"),
  ]);
  return {
    modules: unwrap(modules).map((m) => ({ key: m.key, name: m.name, description: m.description, tier: m.tier as CatalogueModule["tier"], dependsOn: m.depends_on })),
    permissions: unwrap(permissions).map((p) => ({ key: p.key, module: p.module_key, label: p.label, description: p.description, implies: p.implies })),
  };
}

export type OrgSummary = { id: string; slug: string; name: string; status: string; plan: string; country: string; createdAt: string };

export async function listOrganizations(input: { cursor?: string; limit: number }): Promise<Page<OrgSummary>> {
  let query = createServiceClient()
    .schema("platform")
    .from("organizations")
    .select("id, slug, name, status, plan, country, created_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  const after = decodeCursor(input.cursor);
  if (after) query = query.or(`created_at.lt.${after.sort},and(created_at.eq.${after.sort},id.lt.${after.id})`);
  const rows = unwrap(await query).map((o) => ({ id: o.id, slug: o.slug, name: o.name, status: o.status, plan: o.plan, country: o.country, createdAt: o.created_at }));
  return toPage(rows, input.limit, (o) => ({ sort: o.createdAt, id: o.id }));
}

export async function getOrganization(id: string) {
  const db = createServiceClient().schema("platform");
  const [org, modules] = await Promise.all([
    db.from("organizations").select("id, slug, name, status, plan, country, time_zone, created_at").eq("id", id).maybeSingle(),
    db.from("org_modules").select("module_key, enabled, updated_at").eq("organization_id", id),
  ]);
  const row = unwrap(org);
  if (!row) throw AppError.notFound();
  return { ...row, modules: unwrap(modules) };
}

export async function createOrganization(input: z.output<typeof createOrgInput>): Promise<string> {
  return unwrap(
    await createServiceClient().schema("platform").rpc("create_organization", {
      p_slug: input.slug,
      p_name: input.name,
      p_country: input.country,
      p_time_zone: input.timeZone,
    }),
  );
}

/** Dependency rules are enforced by the database (platform.set_org_module). */
export async function setOrgModule(orgId: string, moduleKey: string, enabled: boolean, actorId: string): Promise<void> {
  unwrap(
    await createServiceClient().schema("platform").rpc("set_org_module", {
      p_org: orgId,
      p_module: moduleKey,
      p_enabled: enabled,
      p_actor: actorId,
    }),
  );
}

export async function setOrgStatus(orgId: string, status: "active" | "suspended"): Promise<void> {
  unwrap(await createServiceClient().schema("platform").from("organizations").update({ status }).eq("id", orgId));
}

export async function isOperator(userId: string): Promise<boolean> {
  const { data } = await createServiceClient().schema("platform").from("operators").select("user_id").eq("user_id", userId).maybeSingle();
  return Boolean(data);
}

export async function queueDepths() {
  return unwrap(await createServiceClient().schema("jobs").rpc("queue_depths"));
}
