import "server-only";
import { decodeCursor, toPage, type Page } from "@emlynk/core";
import type { AuthContext } from "@emlynk/auth";
import { unwrap } from "@emlynk/auth/server";
import type { CandidateSource } from "../domain";

export type Candidate = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  source: CandidateSource;
  portal: "none" | "invited" | "active";
  createdAt: string;
};

const COLUMNS = "id, first_name, last_name, email, phone, source, auth_user_id, portal_invited_at, created_at";

type Row = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  source: string;
  auth_user_id: string | null;
  portal_invited_at: string | null;
  created_at: string;
};

export const toCandidate = (r: Row): Candidate => ({
  id: r.id,
  firstName: r.first_name,
  lastName: r.last_name,
  email: r.email,
  phone: r.phone,
  source: r.source as CandidateSource,
  portal: r.auth_user_id ? "active" : r.portal_invited_at ? "invited" : "none",
  createdAt: r.created_at,
});

/** Characters that mean something inside a PostgREST or() filter, or to ilike. */
const FILTER_SYNTAX = /[,()*%\\:"]/g;

/**
 * Newest first, a page at a time, optionally filtered by a name or email
 * fragment. RLS limits rows to orgs where the caller holds talent.candidates.view.
 */
export async function listCandidates(ctx: AuthContext, input: { cursor?: string; limit: number; q?: string }): Promise<Page<Candidate>> {
  let query = ctx.db
    .schema("talent")
    .from("candidates")
    .select(COLUMNS)
    .eq("organization_id", ctx.org.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  const q = input.q?.replace(FILTER_SYNTAX, " ").trim();
  const search = q ? `first_name.ilike.*${q}*,last_name.ilike.*${q}*,email.ilike.*${q}*` : null;
  const after = decodeCursor(input.cursor);
  const page = after ? `created_at.lt.${after.sort},and(created_at.eq.${after.sort},id.lt.${after.id})` : null;
  // One or() only: both conditions must hold, so combine them explicitly.
  if (search && page) query = query.or(`and(or(${search}),or(${page}))`);
  else if (search ?? page) query = query.or((search ?? page)!);
  const rows = unwrap(await query).map(toCandidate);
  return toPage(rows, input.limit, (r) => ({ sort: r.createdAt, id: r.id }));
}

export async function getCandidate(ctx: AuthContext, candidateId: string): Promise<Candidate | null> {
  const row = unwrap(
    await ctx.db.schema("talent").from("candidates").select(COLUMNS).eq("organization_id", ctx.org.id).eq("id", candidateId).maybeSingle(),
  );
  return row ? toCandidate(row) : null;
}

/** Several candidates by id (for other modules' lists), in no particular order. */
export async function getCandidates(ctx: AuthContext, candidateIds: readonly string[]): Promise<Candidate[]> {
  if (!candidateIds.length) return [];
  const rows = unwrap(
    await ctx.db
      .schema("talent")
      .from("candidates")
      .select(COLUMNS)
      .eq("organization_id", ctx.org.id)
      .in("id", [...new Set(candidateIds)]),
  );
  return rows.map(toCandidate);
}
