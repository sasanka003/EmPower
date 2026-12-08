import "server-only";
import type { z } from "zod";
import { AppError, decodeCursor, mutation, orgTag, toPage, type Mutation, type Page } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import { ensureCandidate, getCandidates, inviteToPortal, fullName } from "@emlynk/talent";
import type { AttemptStatus, inviteInput, ReviewStatus } from "../domain";
import { getAssessment } from "./queries";

/** Inviting candidates to an assessment, and the list of who was invited. */

export const invitesTag = (orgId: string, assessmentId: string) => orgTag(orgId, "assessments", "invites", assessmentId);

export async function inviteCandidate(ctx: AuthContext, input: z.output<typeof inviteInput>): Promise<Mutation<{ candidateId: string; again: boolean }>> {
  requirePermission(ctx, "assessments.invites.manage");
  const assessment = await getAssessment(ctx, input.assessmentId);
  if (!assessment) throw AppError.notFound();
  if (assessment.status !== "live") throw AppError.invalid("Open the assessment to candidates before inviting anyone.");

  // Adds the person to Candidates if they're new (that needs Manage candidates too).
  const candidate = await ensureCandidate(ctx, { firstName: input.firstName, lastName: input.lastName, email: input.email, phone: null, source: "assessment" });
  const { error } = await ctx.db
    .schema("assessments")
    .from("invites")
    .insert({ organization_id: ctx.org.id, assessment_id: assessment.id, candidate_id: candidate.id, invited_by: ctx.user.id });
  const again = error?.code === "23505";
  if (error && !again) throw toAppError(error);

  await inviteToPortal(ctx, { candidateId: candidate.id }, { intro: `You're invited to take the "${assessment.title}" assessment.` });
  await audit(ctx, { action: "assessments.candidate_invited", entity: "assessment", entityId: assessment.id, data: { candidateId: candidate.id, again } });
  return mutation({ candidateId: candidate.id, again }, [invitesTag(ctx.org.id, assessment.id)]);
}

/** Withdraws an invitation the candidate hasn't started. */
export async function withdrawInvite(ctx: AuthContext, input: { assessmentId: string; candidateId: string }): Promise<Mutation<null>> {
  requirePermission(ctx, "assessments.invites.manage");
  const started = unwrap(
    await ctx.db.schema("assessments").from("attempts").select("id").eq("assessment_id", input.assessmentId).eq("candidate_id", input.candidateId).maybeSingle(),
  );
  if (started) throw AppError.invalid("They've already started, so the invitation can't be withdrawn.");
  const deleted = unwrap(
    await ctx.db
      .schema("assessments")
      .from("invites")
      .delete()
      .eq("organization_id", ctx.org.id)
      .eq("assessment_id", input.assessmentId)
      .eq("candidate_id", input.candidateId)
      .select("id"),
  );
  if (!deleted.length) throw AppError.notFound();
  await audit(ctx, { action: "assessments.invite_withdrawn", entity: "assessment", entityId: input.assessmentId, data: { candidateId: input.candidateId } });
  return mutation(null, [invitesTag(ctx.org.id, input.assessmentId)]);
}

export type InviteRow = {
  candidateId: string;
  name: string;
  email: string;
  invitedAt: string;
  attempt: { id: string; status: AttemptStatus; reviewStatus: ReviewStatus; totalScore: number | null; maxScore: number } | null;
};

/** Who was invited, newest first. Attempt details only for people who may see submissions. */
export async function listInvites(ctx: AuthContext, assessmentId: string, page: { cursor?: string; limit: number }): Promise<Page<InviteRow>> {
  let query = ctx.db
    .schema("assessments")
    .from("invites")
    .select("id, candidate_id, created_at")
    .eq("organization_id", ctx.org.id)
    .eq("assessment_id", assessmentId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(page.limit + 1);
  const after = decodeCursor(page.cursor);
  if (after) query = query.or(`created_at.lt.${after.sort},and(created_at.eq.${after.sort},id.lt.${after.id})`);
  const invites = unwrap(await query);
  const ids = invites.map((i) => i.candidate_id);
  const [candidates, attempts] = await Promise.all([
    getCandidates(ctx, ids),
    ids.length
      ? ctx.db
          .schema("assessments")
          .from("attempts")
          .select("id, candidate_id, status, review_status, total_score, max_score")
          .eq("assessment_id", assessmentId)
          .in("candidate_id", ids)
          .then(unwrap)
      : [],
  ]);
  const people = new Map(candidates.map((c) => [c.id, c]));
  const attemptOf = new Map(attempts.map((a) => [a.candidate_id, a]));
  const rows = invites.map((i): InviteRow & { id: string } => {
    const c = people.get(i.candidate_id);
    const a = attemptOf.get(i.candidate_id);
    return {
      id: i.id,
      candidateId: i.candidate_id,
      name: c ? fullName(c) : "Hidden candidate",
      email: c?.email ?? "",
      invitedAt: i.created_at,
      attempt: a
        ? { id: a.id, status: a.status as AttemptStatus, reviewStatus: a.review_status as ReviewStatus, totalScore: a.total_score, maxScore: a.max_score }
        : null,
    };
  });
  return toPage(rows, page.limit, (r) => ({ sort: r.invitedAt, id: r.id }));
}
