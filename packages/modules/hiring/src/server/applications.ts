import "server-only";
import type { z } from "zod";
import { AppError, mutation, type Mutation } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, unwrap } from "@emlynk/auth/server";
import { getCandidate, type Candidate } from "@emlynk/talent";
import { totalEvaluation, type ApplicationStatus, type Criterion, type EvaluationScore, type evaluationInput } from "../domain";
import { jobTag } from "./jobs";

export type TimelineEntry = { id: number; type: string; payload: Record<string, unknown>; actorId: string | null; occurredAt: string };
export type Evaluation = { id: string; stepId: string; evaluatorId: string; scores: EvaluationScore[]; total: number; maxTotal: number; notes: string; updatedAt: string };
export type ApplicationDetail = {
  id: string;
  jobId: string;
  jobTitle: string;
  stepId: string | null;
  status: ApplicationStatus;
  source: string;
  movedAt: string;
  createdAt: string;
  candidate: Candidate;
  timeline: TimelineEntry[];
  evaluations: Evaluation[];
};

/** One application with its candidate, last 100 timeline entries and every evaluation. */
export async function getApplication(ctx: AuthContext, id: string): Promise<ApplicationDetail | null> {
  const db = ctx.db.schema("hiring");
  const [appResult, eventsResult, evalsResult] = await Promise.all([
    db.from("applications").select("id, job_id, candidate_id, step_id, status, source, moved_at, created_at, jobs(title)").eq("organization_id", ctx.org.id).eq("id", id).maybeSingle(),
    db.from("application_events").select("id, type, payload, actor_id, occurred_at").eq("organization_id", ctx.org.id).eq("application_id", id).order("occurred_at", { ascending: false }).limit(100),
    db.from("evaluations").select("id, step_id, evaluator_id, scores, total, max_total, notes, updated_at").eq("organization_id", ctx.org.id).eq("application_id", id).limit(200),
  ]);
  const r = unwrap(appResult);
  if (!r) return null;
  const candidate = await getCandidate(ctx, r.candidate_id);
  if (!candidate) return null;
  return {
    id: r.id,
    jobId: r.job_id,
    jobTitle: (r.jobs as unknown as { title: string } | null)?.title ?? "",
    stepId: r.step_id,
    status: r.status as ApplicationStatus,
    source: r.source,
    movedAt: r.moved_at,
    createdAt: r.created_at,
    candidate,
    timeline: unwrap(eventsResult).map((e) => ({ id: e.id, type: e.type, payload: e.payload as Record<string, unknown>, actorId: e.actor_id, occurredAt: e.occurred_at })),
    evaluations: unwrap(evalsResult).map((e) => ({
      id: e.id,
      stepId: e.step_id,
      evaluatorId: e.evaluator_id,
      scores: e.scores as EvaluationScore[],
      total: Number(e.total),
      maxTotal: Number(e.max_total),
      notes: e.notes,
      updatedAt: e.updated_at,
    })),
  };
}

/** Saves the caller's own evaluation of an application at one step. */
export async function saveEvaluation(ctx: AuthContext, input: z.output<typeof evaluationInput>): Promise<Mutation<{ total: number; maxTotal: number }>> {
  requirePermission(ctx, "hiring.applications.evaluate");
  const app = unwrap(await ctx.db.schema("hiring").from("applications").select("id, job_id").eq("organization_id", ctx.org.id).eq("id", input.applicationId).maybeSingle());
  if (!app) throw AppError.notFound();
  const step = unwrap(
    await ctx.db.schema("hiring").from("job_steps").select("id, criteria").eq("organization_id", ctx.org.id).eq("job_id", app.job_id).eq("id", input.stepId).maybeSingle(),
  );
  if (!step) throw AppError.notFound();
  const result = totalEvaluation(step.criteria as Criterion[], input.scores);
  if ("error" in result) throw AppError.invalid(result.error);
  unwrap(
    await ctx.db.schema("hiring").from("evaluations").upsert(
      {
        organization_id: ctx.org.id,
        application_id: app.id,
        step_id: step.id,
        evaluator_id: ctx.user.id,
        scores: result.scores,
        total: result.total,
        max_total: result.maxTotal,
        notes: input.notes,
      },
      { onConflict: "application_id,step_id,evaluator_id" },
    ),
  );
  unwrap(
    await ctx.db
      .schema("hiring")
      .from("application_events")
      .insert({ organization_id: ctx.org.id, application_id: app.id, type: "evaluated", payload: { stepId: step.id, total: result.total, maxTotal: result.maxTotal }, actor_id: ctx.user.id }),
  );
  await audit(ctx, { action: "hiring.application_evaluated", entity: "application", entityId: app.id, data: { stepId: step.id } });
  return mutation({ total: result.total, maxTotal: result.maxTotal }, [jobTag(ctx.org.id, app.job_id)]);
}
