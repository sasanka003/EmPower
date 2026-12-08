import "server-only";
import { decodeCursor, toPage, type Page } from "@emlynk/core";
import type { AuthContext } from "@emlynk/auth";
import { unwrap } from "@emlynk/auth/server";
import { parseDraft, type AssessmentStatus, type Draft } from "../domain";
import { imageUrls } from "./system";

export type AssessmentSummary = {
  id: string;
  title: string;
  slug: string;
  status: AssessmentStatus;
  /** The live version's number, or null if never published. */
  version: number | null;
  hasUnpublishedChanges: boolean;
  updatedAt: string;
};

export type Assessment = AssessmentSummary & {
  aiEnabled: boolean;
  opensAt: string | null;
  closesAt: string | null;
  draft: Draft;
  revision: number;
  publishedAt: string | null;
};

const SUMMARY = "id, title, slug, status, revision, published_revision, updated_at, version:versions!assessments_current_version_fkey(number, published_at)";

type SummaryRow = {
  id: string;
  title: string;
  slug: string;
  status: string;
  revision: number;
  published_revision: number | null;
  updated_at: string;
  version: { number: number; published_at: string } | null;
};

const toSummary = (r: SummaryRow): AssessmentSummary => ({
  id: r.id,
  title: r.title,
  slug: r.slug,
  status: r.status as AssessmentStatus,
  version: r.version?.number ?? null,
  hasUnpublishedChanges: r.published_revision !== r.revision,
  updatedAt: r.updated_at,
});

const FILTER_SYNTAX = /[,()*%\\:"]/g;

/** Recently changed first, a page at a time, optionally filtered by title. */
export async function listAssessments(ctx: AuthContext, input: { cursor?: string; limit: number; q?: string }): Promise<Page<AssessmentSummary>> {
  let query = ctx.db
    .schema("assessments")
    .from("assessments")
    .select(SUMMARY)
    .eq("organization_id", ctx.org.id)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  const q = input.q?.replace(FILTER_SYNTAX, " ").trim();
  if (q) query = query.ilike("title", `%${q}%`);
  const after = decodeCursor(input.cursor);
  if (after) query = query.or(`updated_at.lt.${after.sort},and(updated_at.eq.${after.sort},id.lt.${after.id})`);
  const rows = unwrap(await query).map((r) => toSummary(r as SummaryRow));
  return toPage(rows, input.limit, (r) => ({ sort: r.updatedAt, id: r.id }));
}

export async function getAssessment(ctx: AuthContext, assessmentId: string): Promise<Assessment | null> {
  const row = unwrap(
    await ctx.db
      .schema("assessments")
      .from("assessments")
      .select(`${SUMMARY}, ai_enabled, opens_at, closes_at, draft`)
      .eq("organization_id", ctx.org.id)
      .eq("id", assessmentId)
      .maybeSingle(),
  );
  if (!row) return null;
  const summary = toSummary(row as SummaryRow);
  return {
    ...summary,
    aiEnabled: row.ai_enabled,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    draft: parseDraft(row.draft),
    revision: row.revision,
    publishedAt: (row as SummaryRow).version?.published_at ?? null,
  };
}

/** Links to show the draft's images in the editor (an hour long). */
export async function getImageUrls(ctx: AuthContext, assessment: Pick<Assessment, "draft">): Promise<Record<string, string>> {
  if (!assessment.draft.images.length) return {};
  return imageUrls(ctx.org.id, assessment.draft.images.map((i) => i.fileId));
}
