import "server-only";
import type { z } from "zod";
import { AppError, mutation, orgTag, type Mutation } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import { candidateNames, fullName } from "@emlynk/talent";
import type { interviewRef, outcomeInput } from "../domain";
import { interviewsTag } from "./slots";
import { interviewById, publishUpdate, revokePickLinks, sendCalendarEmail, sendPickLink, stepTemplateId } from "./system";
import { INTERVIEW_COLUMNS, toInterview, type Interview, type InterviewRow } from "./system/rows";

export type InterviewListItem = Interview & { candidateName: string };
export const myInterviewsTag = (orgId: string, userId: string) => orgTag(orgId, "interviews", "mine", userId);

async function withNames(ctx: AuthContext, rows: Interview[]): Promise<InterviewListItem[]> {
  const names = await candidateNames(ctx.org.id, rows.map((r) => r.candidateId));
  return rows.map((r) => ({ ...r, candidateName: names.has(r.candidateId) ? fullName(names.get(r.candidateId)!) : "—" }));
}

/** A job's interviews: open ones first by time, then the rest (at most 200). */
export async function listJobInterviews(ctx: AuthContext, jobId: string): Promise<InterviewListItem[]> {
  const rows = unwrap(
    await ctx.db.schema("interviews").from("interviews").select(INTERVIEW_COLUMNS).eq("organization_id", ctx.org.id).eq("job_id", jobId).order("starts_at", { nullsFirst: true }).limit(200),
  );
  return withNames(ctx, rows.map(toInterview));
}

/** Scheduled interviews from today on: the caller's own as a panel member, or everyone's (RLS needs interviews.interviews.view). */
export async function listUpcoming(ctx: AuthContext, opts: { mine: boolean }): Promise<InterviewListItem[]> {
  const since = new Date(Date.now() - 12 * 3_600_000).toISOString();
  const table = ctx.db.schema("interviews").from("interviews");
  const query = opts.mine
    ? table.select(`${INTERVIEW_COLUMNS}, panel!inner(user_id)`).eq("panel.user_id", ctx.user.id)
    : table.select(INTERVIEW_COLUMNS);
  const rows = unwrap(await query.eq("organization_id", ctx.org.id).eq("status", "scheduled").gt("ends_at", since).order("starts_at").limit(100));
  return withNames(ctx, (rows as unknown as InterviewRow[]).map(toInterview));
}

async function load(ctx: AuthContext, id: string): Promise<Interview> {
  const r = unwrap(await ctx.db.schema("interviews").from("interviews").select(INTERVIEW_COLUMNS).eq("organization_id", ctx.org.id).eq("id", id).maybeSingle());
  if (!r) throw AppError.notFound();
  return toInterview(r);
}

export async function recordOutcome(ctx: AuthContext, input: z.output<typeof outcomeInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "interviews.interviews.manage");
  const interview = await load(ctx, input.interviewId);
  if (interview.status !== "scheduled") throw AppError.invalid("Only a scheduled interview can be marked completed or no-show.");
  const rows = unwrap(
    await ctx.db.schema("interviews").from("interviews").update({ status: input.status, notes: input.notes }).eq("id", interview.id).eq("status", "scheduled").select("id"),
  );
  if (!rows.length) throw AppError.conflict("Someone else changed this interview. Reload and try again.");
  await publishUpdate(ctx.org.id, interview.applicationId, input.status === "completed" ? "Interview completed" : "Didn't attend the interview");
  await audit(ctx, { action: `interviews.${input.status === "completed" ? "completed" : "no_show_recorded"}`, entity: "interview", entityId: interview.id });
  return mutation(null, [interviewsTag(ctx.org.id, interview.jobId), myInterviewsTag(ctx.org.id, ctx.user.id)]);
}

/** Frees the time and sends the candidate a new link (and a calendar cancellation if a time was booked). */
export async function postponeInterview(ctx: AuthContext, input: z.output<typeof interviewRef>): Promise<Mutation<null>> {
  requirePermission(ctx, "interviews.interviews.manage");
  const before = await load(ctx, input.interviewId);
  const { error } = await ctx.db.schema("interviews").rpc("release", { p_interview_id: before.id, p_cancel: false });
  if (error) throw toAppError(error);
  const after = (await interviewById(before.id))!;
  if (before.status === "scheduled") await sendCalendarEmail({ ...before, icsSequence: after.icsSequence }, "CANCEL");
  await sendPickLink(after, { actorId: ctx.user.id, again: true });
  await publishUpdate(ctx.org.id, before.applicationId, "Interview postponed: a new link was sent");
  await audit(ctx, { action: "interviews.postponed", entity: "interview", entityId: before.id });
  return mutation(null, [interviewsTag(ctx.org.id, before.jobId)]);
}

export async function cancelInterview(ctx: AuthContext, input: z.output<typeof interviewRef>): Promise<Mutation<null>> {
  requirePermission(ctx, "interviews.interviews.manage");
  const before = await load(ctx, input.interviewId);
  const { error } = await ctx.db.schema("interviews").rpc("release", { p_interview_id: before.id, p_cancel: true });
  if (error) throw toAppError(error);
  await revokePickLinks(ctx.org.id, before.id);
  if (before.status === "scheduled") await sendCalendarEmail({ ...before, icsSequence: before.icsSequence + 1 }, "CANCEL");
  await publishUpdate(ctx.org.id, before.applicationId, "Interview cancelled");
  await audit(ctx, { action: "interviews.cancelled", entity: "interview", entityId: before.id });
  return mutation(null, [interviewsTag(ctx.org.id, before.jobId)]);
}

/** Sends a fresh pick-a-time link (the old one stops working). */
export async function resendLink(ctx: AuthContext, input: z.output<typeof interviewRef>): Promise<Mutation<null>> {
  requirePermission(ctx, "interviews.interviews.manage");
  const interview = await load(ctx, input.interviewId);
  if (interview.status !== "awaiting_selection") throw AppError.invalid("They've already chosen a time. Postpone the interview to let them choose again.");
  await sendPickLink(interview, { emailTemplateId: await stepTemplateId(ctx.org.id, interview.stepId), actorId: ctx.user.id });
  await audit(ctx, { action: "interviews.link_resent", entity: "interview", entityId: interview.id });
  return mutation(null, [interviewsTag(ctx.org.id, interview.jobId)]);
}
