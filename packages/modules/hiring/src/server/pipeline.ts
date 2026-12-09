import "server-only";
import type { z } from "zod";
import { AppError, decodeCursor, mutation, toPage, type Mutation, type Page } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import { ensureCandidate, fullName, getCandidates } from "@emlynk/talent";
import { canSetStatus, MOVE_NOW_LIMIT, type addApplicationInput, type ApplicationStatus, type moveInput, type noteInput, type statusInput } from "../domain";
import { jobTag } from "./jobs";
import { queueBulkMove } from "./system";

export type PipelineRow = { id: string; candidateId: string; name: string; email: string; status: ApplicationStatus; movedAt: string; source: string };

/** One step's applications ("unplaced" for none), longest-waiting first. */
export async function listStepApplications(
  ctx: AuthContext,
  input: { jobId: string; stepId: string | null; statuses: readonly ApplicationStatus[]; cursor?: string; limit: number },
): Promise<Page<PipelineRow>> {
  let query = ctx.db
    .schema("hiring")
    .from("applications")
    .select("id, candidate_id, status, moved_at, source")
    .eq("organization_id", ctx.org.id)
    .eq("job_id", input.jobId)
    .in("status", [...input.statuses])
    .order("moved_at")
    .order("id")
    .limit(input.limit + 1);
  query = input.stepId ? query.eq("step_id", input.stepId) : query.is("step_id", null);
  const after = decodeCursor(input.cursor);
  if (after) query = query.or(`moved_at.gt.${after.sort},and(moved_at.eq.${after.sort},id.gt.${after.id})`);
  const rows = unwrap(await query);
  const people = new Map((await getCandidates(ctx, rows.map((r) => r.candidate_id))).map((c) => [c.id, c]));
  const items = rows.map((r) => {
    const c = people.get(r.candidate_id);
    return { id: r.id, candidateId: r.candidate_id, name: c ? fullName(c) : "—", email: c?.email ?? "", status: r.status as ApplicationStatus, movedAt: r.moved_at, source: r.source };
  });
  return toPage(items, input.limit, (r) => ({ sort: r.movedAt, id: r.id }));
}

/** Adds a person (new or already a candidate) to a job, in its first step. */
export async function addApplication(
  ctx: AuthContext,
  input: z.output<typeof addApplicationInput> & { sendEmail?: boolean; source?: "manual" | "mailbox"; sourceRef?: Record<string, string> },
): Promise<Mutation<{ id: string }>> {
  requirePermission(ctx, "hiring.applications.manage");
  const job = unwrap(
    await ctx.db.schema("hiring").from("jobs").select("id, status, job_steps(id, position)").eq("organization_id", ctx.org.id).eq("id", input.jobId).maybeSingle(),
  );
  if (!job) throw AppError.notFound();
  if (job.status === "closed") throw AppError.invalid("This job is closed. Open it again to add candidates.");
  const candidate = await ensureCandidate(ctx, {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    phone: null,
    source: input.source === "mailbox" ? "email" : "application",
  });
  const { data, error } = await ctx.db
    .schema("hiring")
    .from("applications")
    .insert({ organization_id: ctx.org.id, job_id: job.id, candidate_id: candidate.id, added_by: ctx.user.id, source: input.source ?? "manual", source_ref: input.sourceRef ?? {} })
    .select("id")
    .single();
  if (error) throw error.code === "23505" ? AppError.conflict("They're already in this job.") : toAppError(error);
  unwrap(await ctx.db.schema("hiring").from("application_events").insert({ organization_id: ctx.org.id, application_id: data.id, type: "created", actor_id: ctx.user.id }));
  const first = [...(job.job_steps as { id: string; position: number }[])].sort((a, b) => a.position - b.position)[0];
  if (first) {
    unwrap(
      await ctx.db.schema("hiring").rpc("move_applications", { p_job_id: job.id, p_application_ids: [data.id], p_step_id: first.id, p_send_email: input.sendEmail ?? true }),
    );
  }
  await audit(ctx, { action: "hiring.application_added", entity: "application", entityId: data.id, data: { jobId: job.id, candidateId: candidate.id } });
  return mutation({ id: data.id }, [jobTag(ctx.org.id, job.id)]);
}

/** Moves applications into a step. Up to MOVE_NOW_LIMIT at once; more are moved by a background job. */
export async function moveApplications(ctx: AuthContext, input: z.output<typeof moveInput>): Promise<Mutation<{ moved: number; queued: number }>> {
  requirePermission(ctx, "hiring.applications.manage");
  const ids = [...new Set(input.applicationIds)];
  if (ids.length <= MOVE_NOW_LIMIT) {
    const moved = unwrap(
      await ctx.db.schema("hiring").rpc("move_applications", { p_job_id: input.jobId, p_application_ids: ids, p_step_id: input.stepId, p_send_email: input.sendEmail }),
    );
    await audit(ctx, { action: "hiring.applications_moved", entity: "job", entityId: input.jobId, data: { stepId: input.stepId, count: moved } });
    return mutation({ moved, queued: 0 }, [jobTag(ctx.org.id, input.jobId)]);
  }
  const step = unwrap(
    await ctx.db.schema("hiring").from("job_steps").select("id").eq("organization_id", ctx.org.id).eq("job_id", input.jobId).eq("id", input.stepId).maybeSingle(),
  );
  if (!step) throw AppError.notFound();
  await queueBulkMove({ orgId: ctx.org.id, jobId: input.jobId, applicationIds: ids, stepId: input.stepId, sendEmail: input.sendEmail, actorId: ctx.user.id });
  await audit(ctx, { action: "hiring.applications_move_queued", entity: "job", entityId: input.jobId, data: { stepId: input.stepId, count: ids.length } });
  return mutation({ moved: 0, queued: ids.length }, [jobTag(ctx.org.id, input.jobId)]);
}

/** Puts applications on hold, rejects, hires, or makes them active again. */
export async function setApplicationStatus(ctx: AuthContext, input: z.output<typeof statusInput>): Promise<Mutation<{ changed: number }>> {
  requirePermission(ctx, "hiring.applications.manage");
  const rows = unwrap(
    await ctx.db.schema("hiring").from("applications").select("id, status").eq("organization_id", ctx.org.id).eq("job_id", input.jobId).in("id", input.applicationIds),
  );
  const ids = rows.filter((r) => canSetStatus(r.status as ApplicationStatus, input.status)).map((r) => r.id);
  if (!ids.length) return mutation({ changed: 0 });
  unwrap(await ctx.db.schema("hiring").from("applications").update({ status: input.status }).eq("organization_id", ctx.org.id).in("id", ids));
  unwrap(
    await ctx.db
      .schema("hiring")
      .from("application_events")
      .insert(ids.map((id) => ({ organization_id: ctx.org.id, application_id: id, type: "status", payload: { status: input.status, note: input.note || undefined }, actor_id: ctx.user.id }))),
  );
  await audit(ctx, { action: "hiring.applications_status_set", entity: "job", entityId: input.jobId, data: { status: input.status, count: ids.length } });
  return mutation({ changed: ids.length }, [jobTag(ctx.org.id, input.jobId)]);
}

export async function addApplicationNote(ctx: AuthContext, input: z.output<typeof noteInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "hiring.applications.manage");
  const app = unwrap(await ctx.db.schema("hiring").from("applications").select("job_id").eq("organization_id", ctx.org.id).eq("id", input.applicationId).maybeSingle());
  if (!app) throw AppError.notFound();
  unwrap(
    await ctx.db
      .schema("hiring")
      .from("application_events")
      .insert({ organization_id: ctx.org.id, application_id: input.applicationId, type: "note", payload: { note: input.note }, actor_id: ctx.user.id }),
  );
  return mutation(null, [jobTag(ctx.org.id, app.job_id)]);
}
