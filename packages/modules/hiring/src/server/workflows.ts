import "server-only";
import type { z } from "zod";
import { AppError, mutation, orgTag, type Mutation } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import type { workflowInput, workflowUpdateInput } from "../domain";
import { STEP_COLUMNS, stepsJson, toStep, type StepRow, type StepView } from "./steps";

export const workflowsTag = (orgId: string) => orgTag(orgId, "hiring", "workflows");

export type WorkflowSummary = { id: string; name: string; description: string; archived: boolean; stepCount: number };
export type Workflow = WorkflowSummary & { steps: StepView[] };

/** Workflow templates, by name. A short list per organization, so not paginated beyond 200. */
export async function listWorkflows(ctx: AuthContext, opts: { includeArchived?: boolean } = {}): Promise<WorkflowSummary[]> {
  let query = ctx.db
    .schema("hiring")
    .from("workflow_templates")
    .select("id, name, description, archived, template_steps(count)")
    .eq("organization_id", ctx.org.id)
    .order("name")
    .limit(200);
  if (!opts.includeArchived) query = query.eq("archived", false);
  return unwrap(await query).map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    archived: r.archived,
    stepCount: (r.template_steps as unknown as { count: number }[])[0]?.count ?? 0,
  }));
}

export async function getWorkflow(ctx: AuthContext, id: string): Promise<Workflow | null> {
  const r = unwrap(
    await ctx.db.schema("hiring").from("workflow_templates").select(`id, name, description, archived, template_steps(${STEP_COLUMNS})`).eq("organization_id", ctx.org.id).eq("id", id).maybeSingle(),
  );
  if (!r) return null;
  const steps = (r.template_steps as StepRow[]).map(toStep).sort((a, b) => a.position - b.position);
  return { id: r.id, name: r.name, description: r.description, archived: r.archived, stepCount: steps.length, steps };
}

export async function createWorkflow(ctx: AuthContext, input: z.output<typeof workflowInput>): Promise<Mutation<{ id: string }>> {
  requirePermission(ctx, "hiring.workflows.manage");
  const { data, error } = await ctx.db
    .schema("hiring")
    .from("workflow_templates")
    .insert({ organization_id: ctx.org.id, name: input.name, description: input.description, created_by: ctx.user.id })
    .select("id")
    .single();
  if (error) throw error.code === "23505" ? AppError.conflict("A workflow with that name already exists.") : toAppError(error);
  const saved = await ctx.db.schema("hiring").rpc("save_template_steps", { p_template_id: data.id, p_steps: stepsJson(input.steps) });
  if (saved.error) {
    await ctx.db.schema("hiring").from("workflow_templates").delete().eq("id", data.id);
    throw toAppError(saved.error);
  }
  await audit(ctx, { action: "hiring.workflow_created", entity: "workflow_template", entityId: data.id });
  return mutation({ id: data.id }, [workflowsTag(ctx.org.id)]);
}

/** Saves a workflow. Jobs made from it keep their own copy of the steps. */
export async function updateWorkflow(ctx: AuthContext, input: z.output<typeof workflowUpdateInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "hiring.workflows.manage");
  const { data, error } = await ctx.db
    .schema("hiring")
    .from("workflow_templates")
    .update({ name: input.name, description: input.description, archived: input.archived })
    .eq("organization_id", ctx.org.id)
    .eq("id", input.workflowId)
    .select("id");
  if (error) throw error.code === "23505" ? AppError.conflict("A workflow with that name already exists.") : toAppError(error);
  if (!data.length) throw AppError.notFound();
  unwrap(await ctx.db.schema("hiring").rpc("save_template_steps", { p_template_id: input.workflowId, p_steps: stepsJson(input.steps) }));
  await audit(ctx, { action: "hiring.workflow_updated", entity: "workflow_template", entityId: input.workflowId });
  return mutation(null, [workflowsTag(ctx.org.id)]);
}
