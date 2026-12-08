import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import type { Db } from "@emlynk/db";
import { getDb, getSessionUser } from "@emlynk/auth/next";
import { getUserFromClaims, unwrap, type SessionUser } from "@emlynk/auth/server";
import { getPortalOrg, type PublicOrg } from "./system";

/**
 * Who is using the candidate portal, here. The organization comes from the
 * host (proxy.ts rewrites <org>.<portal domain> to /c/<org>); the candidate
 * is the row of that organization linked to the signed-in account, read
 * through RLS (candidates_read_self), so nothing here trusts the browser.
 */
export type PortalContext = {
  org: PublicOrg;
  user: SessionUser;
  candidate: { id: string; firstName: string; lastName: string; email: string };
  /** The candidate's own session client: RLS shows them only their own rows. */
  db: Db;
};

export type PortalResolution =
  | { status: "anonymous"; org: PublicOrg }
  | { status: "not_candidate"; org: PublicOrg; user: SessionUser }
  | { status: "ok"; context: PortalContext };

/** The portal's organization, or the not-found page (unknown, suspended, or not using talent). */
export const requirePortalOrg = cache(async (slug: string): Promise<PublicOrg> => {
  const org = await getPortalOrg(slug);
  if (!org) notFound();
  return org;
});

export const resolvePortal = cache(async (slug: string): Promise<PortalResolution> => {
  const org = await requirePortalOrg(slug);
  const user = await getSessionUser();
  if (!user) return { status: "anonymous", org };
  return withCandidate(org, user, await getDb());
});

async function withCandidate(org: PublicOrg, user: SessionUser, db: Db): Promise<PortalResolution> {
  const row = unwrap(
    await db
      .schema("talent")
      .from("candidates")
      .select("id, first_name, last_name, email")
      .eq("organization_id", org.id)
      .eq("auth_user_id", user.id)
      .maybeSingle(),
  );
  if (!row) return { status: "not_candidate", org, user };
  return {
    status: "ok",
    context: { org, user, db, candidate: { id: row.id, firstName: row.first_name, lastName: row.last_name, email: row.email } },
  };
}

/**
 * For portal pages: the signed-in candidate of this organization, or the
 * login page. `here` is the path to come back to after signing in (portal
 * paths have no /c/<org> prefix: the host already says which org).
 */
export async function requirePortalCandidate(slug: string, here = "/"): Promise<PortalContext> {
  const result = await resolvePortal(slug);
  if (result.status === "ok") return result.context;
  const next = here === "/" ? "" : `next=${encodeURIComponent(here)}`;
  if (result.status === "not_candidate") redirect(`/login?account=other${next ? `&${next}` : ""}`);
  redirect(`/login${next ? `?${next}` : ""}`);
}

/** For portal Server Actions and route handlers: never cached, fresh from the session. */
export async function getPortalCandidateForAction(slug: string): Promise<PortalContext | null> {
  const org = await getPortalOrg(slug);
  if (!org) return null;
  const db = await getDb();
  const user = await getUserFromClaims(db);
  if (!user) return null;
  const result = await withCandidate(org, user, db);
  return result.status === "ok" ? result.context : null;
}
