import "server-only";
import type { z } from "zod";
import { isAiConfigured } from "@emlynk/ai";
import { AppError, mutation, orgTag, type Mutation } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import { findTask, needsAi, sumMarks, toReviewPoints, type manualScoreInput } from "../domain";
import { downloadUrl, versionSnapshot } from "./system";
import { requestAiScores } from "./system/scoring";

/** Reviewers' use cases. Each authorizes itself. */

const REVIEW = "assessments.submissions.review";
export const submissionsTag = (orgId: string) => orgTag(orgId, "assessments", "submissions");
const submissionTag = (orgId: string, id: string) => orgTag(orgId, "assessments", "submissions", id);
const tags = (ctx: AuthContext, id: string) => [submissionsTag(ctx.org.id), submissionTag(ctx.org.id, id)];

async function requireSubmitted(ctx: AuthContext, attemptId: string) {
  const row = unwrap(
    await ctx.db
      .schema("assessments")
      .from("attempts")
      .select("id, status, version_id, review_status")
      .eq("organization_id", ctx.org.id)
      .eq("id", attemptId)
      .maybeSingle(),
  );
  if (!row) throw AppError.notFound();
  if (row.status === "in_progress") throw AppError.invalid("The candidate is still working on this. Score it after they submit.");
  return row;
}

/** A reviewer's marks for one task. They replace automatic and AI scores for that task. */
export async function scoreTask(ctx: AuthContext, input: z.output<typeof manualScoreInput>): Promise<Mutation<{ total: number }>> {
  requirePermission(ctx, REVIEW);
  const attempt = await requireSubmitted(ctx, input.attemptId);
  const task = findTask(await versionSnapshot(attempt.version_id), input.taskId);
  if (!task) throw AppError.notFound("That task isn't in this assessment.");
  const points = toReviewPoints(task, input.points);
  const total = sumMarks(points);
  const { error } = await ctx.db.schema("assessments").from("evaluations").insert({
    organization_id: ctx.org.id,
    attempt_id: attempt.id,
    task_id: task.id,
    source: "manual",
    total_marks: total,
    points,
    feedback: input.feedback,
    created_by: ctx.user.id,
  });
  if (error) throw toAppError(error);
  await audit(ctx, { action: "assessments.submission_scored", entity: "attempt", entityId: attempt.id, data: { taskId: task.id, total } });
  return mutation({ total }, tags(ctx, attempt.id));
}

export async function markReviewed(ctx: AuthContext, input: { attemptId: string }): Promise<Mutation<null>> {
  requirePermission(ctx, REVIEW);
  const attempt = await requireSubmitted(ctx, input.attemptId);
  // Allowed while AI scoring runs: the reviewer's call stands, and the score jobs still queued are skipped.
  const updated = unwrap(
    await ctx.db
      .schema("assessments")
      .from("attempts")
      .update({ review_status: "reviewed", reviewed_by: ctx.user.id, reviewed_at: new Date().toISOString() })
      .eq("organization_id", ctx.org.id)
      .eq("id", attempt.id)
      .select("id"),
  );
  if (!updated.length) throw AppError.notFound();
  await audit(ctx, { action: "assessments.submission_reviewed", entity: "attempt", entityId: attempt.id });
  return mutation(null, tags(ctx, attempt.id));
}

/** Scores every AI-scored task again (e.g. after a failure). Reviewers' own scores still win. */
export async function rerunAi(ctx: AuthContext, input: { attemptId: string }): Promise<Mutation<null>> {
  requirePermission(ctx, REVIEW);
  if (!isAiConfigured()) throw AppError.invalid("AI scoring isn't set up for this workspace. Ask EMLYNK support to turn it on.");
  const attempt = await requireSubmitted(ctx, input.attemptId);
  if (attempt.review_status === "pending_ai") throw AppError.invalid("AI scoring is already running.");
  const tasks = (await versionSnapshot(attempt.version_id)).tasks.filter(needsAi).map((t) => t.id);
  if (!tasks.length) throw AppError.invalid("No task in this assessment is scored by AI.");
  await requestAiScores(attempt.id, tasks);
  await audit(ctx, { action: "assessments.ai_rerun", entity: "attempt", entityId: attempt.id });
  return mutation(null, tags(ctx, attempt.id));
}

/** A one-minute download link for a file the candidate uploaded (never shown inline). */
export async function responseFileLink(ctx: AuthContext, input: { attemptId: string; fileId: string }): Promise<Mutation<{ url: string }>> {
  requirePermission(ctx, "assessments.submissions.view");
  const row = unwrap(
    await ctx.db
      .schema("assessments")
      .from("response_files")
      .select("file_id")
      .eq("organization_id", ctx.org.id)
      .eq("attempt_id", input.attemptId)
      .eq("file_id", input.fileId)
      .eq("confirmed", true)
      .maybeSingle(),
  );
  if (!row) throw AppError.notFound();
  return mutation({ url: await downloadUrl(ctx.org.id, row.file_id) });
}
