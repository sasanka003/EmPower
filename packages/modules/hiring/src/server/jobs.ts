import "server-only";
import type { z } from "zod";
import { AppError, decodeCursor, mutation, orgTag, toPage, type Mutation, type Page } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import type { ApplicationStatus, JobStatus, jobInput, jobStepsInput, jobUpdateInput } from "../domain";
import { STEP_COLUMNS, stepsJson, toStep, type StepRow, type StepView } from "./steps";

export const jobsTag = (orgId: string) => orgTag(orgId, "hiring", "jobs");
export const jobTag = (orgId: string, jobId: string) => orgTag(orgId, "hiring", "job", jobId);

export type JobSummary = { id: string; title: string; status: JobStatus; createdAt: string; openedAt: string | null };
export type StepWithCounts = StepView & { counts: Partial<Record<ApplicationStatus, number>> };
export type Job = JobSummary & { description: string; templateId: string | null; steps: StepWithCounts[]; unplaced: number };

const toSummary = (r: { id: string; title: string; status: string; created_at: string; opened_at: string | null }): JobSummary => ({
  id: r.id,
  title: r.title,
  status: r.status as JobStatus,
  createdAt: r.created_at,
  openedAt: r.opened_at,
});

export async function listJobs(ctx: AuthContext, input: { cursor?: string; limit: number; status?: JobStatus }): Promise<Page<JobSummary>> {
  let query = ctx.db
    .schema("hiring")
    .from("jobs")
    .select("id, title, status, created_at, opened_at")
    .eq("organization_id", ctx.org.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  if (input.status) query = query.eq("status", input.status);
  const after = decodeCursor(input.cursor);
  if (after) query = query.or(`created_at.lt.${after.sort},and(created_at.eq.${after.sort},id.lt.${after.id})`);
  return toPage(unwrap(await query).map(toSummary), input.limit, (r) => ({ sort: r.createdAt, id: r.id }));
}

/** Open jobs, for pickers (the mailbox's "shortlist into a job"). */
export async function openJobOptions(ctx: AuthContext): Promise<{ id: string; title: string }[]> {
  return unwrap(await ctx.db.schema("hiring").from("jobs").select("id, title").eq("organization_id", ctx.org.id).eq("status", "open").order("title").limit(200));
}

export async function getJob(ctx: AuthContext, id: string): Promise<Job | null> {
  const [jobResult, countsResult] = await Promise.all([
    ctx.db
      .schema("hiring")
      .from("jobs")
      .select(`id, title, description, status, template_id, created_at, opened_at, job_steps(${STEP_COLUMNS})`)
      .eq("organization_id", ctx.org.id)
      .eq("id", id)
      .maybeSingle(),
    ctx.db.schema("hiring").rpc("step_counts", { p_job_id: id }),
  ]);
  const r = unwrap(jobResult);
  if (!r) return null;
  const counts = unwrap(countsResult);
  const steps = (r.job_steps as StepRow[])
    .map(toStep)
    .sort((a, b) => a.position - b.position)
    .map((s) => ({ ...s, counts: Object.fromEntries(counts.filter((c) => c.step_id === s.id).map((c) => [c.status, c.n])) }));
  return {
    ...toSummary(r),
    description: r.description,
    templateId: r.template_id,
    steps,
    unplaced: counts.filter((c) => c.step_id === null && (c.status === "active" || c.status === "on_hold")).reduce((n, c) => n + c.n, 0),
  };
}

export async function createJob(ctx: AuthContext, input: z.output<typeof jobInput>): Promise<Mutation<{ id: string }>> {
  requirePermission(ctx, "hiring.jobs.manage");
  const now = new Date().toISOString();
  const { data, error } = await ctx.db
    .schema("hiring")
    .from("jobs")
    .insert({
      organization_id: ctx.org.id,
      title: input.title,
      description: input.description,
      status: input.status,
      template_id: input.workflowId,
      created_by: ctx.user.id,
      opened_at: input.status === "open" ? now : null,
    })
    .select("id")
    .single();
  if (error) throw toAppError(error);
  if (input.workflowId) unwrap(await ctx.db.schema("hiring").rpc("copy_template_steps", { p_job_id: data.id, p_template_id: input.workflowId }));
  await audit(ctx, { action: "hiring.job_created", entity: "job", entityId: data.id, data: { workflowId: input.workflowId } });
  return mutation({ id: data.id }, [jobsTag(ctx.org.id)]);
}

export async function updateJob(ctx: AuthContext, input: z.output<typeof jobUpdateInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "hiring.jobs.manage");
  const current = unwrap(await ctx.db.schema("hiring").from("jobs").select("status").eq("organization_id", ctx.org.id).eq("id", input.jobId).maybeSingle());
  if (!current) throw AppError.notFound();
  const now = new Date().toISOString();
  const changed = current.status !== input.status;
  unwrap(
    await ctx.db
      .schema("hiring")
      .from("jobs")
      .update({
        title: input.title,
        description: input.description,
        status: input.status,
        ...(changed && input.status === "open" ? { opened_at: now, closed_at: null } : {}),
        ...(changed && input.status === "closed" ? { closed_at: now } : {}),
      })
      .eq("organization_id", ctx.org.id)
      .eq("id", input.jobId),
  );
  await audit(ctx, { action: "hiring.job_updated", entity: "job", entityId: input.jobId, data: changed ? { status: input.status } : undefined });
  return mutation(null, [jobsTag(ctx.org.id), jobTag(ctx.org.id, input.jobId)]);
}

export async function saveJobSteps(ctx: AuthContext, input: z.output<typeof jobStepsInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "hiring.jobs.manage");
  unwrap(await ctx.db.schema("hiring").rpc("save_job_steps", { p_job_id: input.jobId, p_steps: stepsJson(input.steps) }));
  await audit(ctx, { action: "hiring.job_steps_saved", entity: "job", entityId: input.jobId, data: { steps: input.steps.length } });
  return mutation(null, [jobTag(ctx.org.id, input.jobId)]);
}
