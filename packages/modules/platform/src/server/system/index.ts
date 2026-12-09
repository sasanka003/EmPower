import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
import { AppError, decodeCursor, orgTag, toPage, type Page } from "@emlynk/core";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import type { z } from "zod";
import { brandSchema, type Brand, type createOrgInput } from "../../domain";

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

// Access tokens --------------------------------------------------------------
// Personal links sent by email (activate a portal account, sign a document,
// pick an interview slot). Only a SHA-256 hash is stored, so a database leak
// exposes no working link; each link is single use, expires, and can be revoked.

export type AccessToken = { id: string; orgId: string; purpose: string; subjectId: string; expiresAt: string };

const tokenHash = (token: string) => `\\x${createHash("sha256").update(token).digest("hex")}`;
const TOKEN_COLUMNS = "id, organization_id, purpose, subject_id, expires_at";
type TokenRow = { id: string; organization_id: string; purpose: string; subject_id: string; expires_at: string };
const toToken = (r: TokenRow): AccessToken => ({ id: r.id, orgId: r.organization_id, purpose: r.purpose, subjectId: r.subject_id, expiresAt: r.expires_at });

/** Issues a link token. Earlier unused tokens for the same purpose and subject are revoked. */
export async function issueAccessToken(input: {
  orgId: string;
  purpose: string;
  subjectId: string;
  ttlDays: number;
  createdBy?: string | null;
}): Promise<string> {
  const db = createServiceClient().schema("platform");
  const now = new Date();
  unwrap(
    await db
      .from("access_tokens")
      .update({ revoked_at: now.toISOString() })
      .eq("organization_id", input.orgId)
      .eq("purpose", input.purpose)
      .eq("subject_id", input.subjectId)
      .is("used_at", null)
      .is("revoked_at", null),
  );
  const token = randomBytes(32).toString("base64url");
  unwrap(
    await db.from("access_tokens").insert({
      organization_id: input.orgId,
      purpose: input.purpose,
      subject_id: input.subjectId,
      token_hash: tokenHash(token),
      expires_at: new Date(now.getTime() + input.ttlDays * 86_400_000).toISOString(),
      created_by: input.createdBy ?? null,
    }),
  );
  return token;
}

/** Revokes every unused link for a purpose and subject (a cancelled interview's pick-a-slot link). */
export async function revokeAccessTokens(input: { orgId: string; purpose: string; subjectId: string }): Promise<void> {
  unwrap(
    await createServiceClient()
      .schema("platform")
      .from("access_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("organization_id", input.orgId)
      .eq("purpose", input.purpose)
      .eq("subject_id", input.subjectId)
      .is("used_at", null)
      .is("revoked_at", null),
  );
}

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{40,64}$/;

/** The token's details if it is valid right now, without using it up (to show a page). */
export async function peekAccessToken(token: string, purpose: string): Promise<AccessToken | null> {
  if (!TOKEN_SHAPE.test(token)) return null;
  const row = unwrap(
    await createServiceClient()
      .schema("platform")
      .from("access_tokens")
      .select(TOKEN_COLUMNS)
      .eq("token_hash", tokenHash(token))
      .eq("purpose", purpose)
      .is("used_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle(),
  );
  return row ? toToken(row) : null;
}

/** Uses the token up in one statement: of two concurrent requests, only one gets it. */
export async function consumeAccessToken(token: string, purpose: string): Promise<AccessToken | null> {
  if (!TOKEN_SHAPE.test(token)) return null;
  const row = unwrap(
    await createServiceClient()
      .schema("platform")
      .from("access_tokens")
      .update({ used_at: new Date().toISOString() })
      .eq("token_hash", tokenHash(token))
      .eq("purpose", purpose)
      .is("used_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .select(TOKEN_COLUMNS)
      .maybeSingle(),
  );
  return row ? toToken(row) : null;
}

// Public org facts ------------------------------------------------------------

export type PublicOrg = { id: string; slug: string; name: string; brand: Brand; timeZone: string; locale: string; modules: string[] };

/**
 * What a public page (the candidate portal) may know about an organization:
 * its name, brand and enabled modules. Null when it doesn't exist or is suspended.
 * Cached per slug for a few minutes.
 */
export async function getPublicOrg(slug: string): Promise<PublicOrg | null> {
  "use cache";
  cacheTag(`org-slug:${slug}`);
  cacheLife("minutes");
  const db = createServiceClient().schema("platform");
  const org = unwrap(
    await db.from("organizations").select("id, slug, name, brand, time_zone, locale").eq("slug", slug).eq("status", "active").maybeSingle(),
  );
  if (!org) return null;
  // Settings changes in the staff app expire this at once; the console runs
  // separately, so its changes (status, modules) show within cacheLife.
  cacheTag(orgTag(org.id, "platform", "organization"));
  const [enabled, kernel] = await Promise.all([
    db.from("org_modules").select("module_key").eq("organization_id", org.id).eq("enabled", true),
    db.from("modules").select("key").eq("tier", "kernel"),
  ]);
  const brand = brandSchema.safeParse(org.brand);
  return {
    id: org.id,
    slug: org.slug,
    name: org.name,
    brand: brand.success ? brand.data : {},
    timeZone: org.time_zone,
    locale: org.locale,
    modules: [...new Set([...unwrap(kernel).map((m) => m.key), ...unwrap(enabled).map((m) => m.module_key)])],
  };
}

export * from "./starter-kits";
