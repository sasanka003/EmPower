import "server-only";
import type { z } from "zod";
import { AppError, mutation, orgTag, toPage, decodeCursor, type Mutation, type Page } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import { sanitizeEmailHtml, type TemplateFormat } from "@emlynk/email/template";
import type { templateInput, templateRef, templateUpdateInput } from "../domain";

const MANAGE = "notify.templates.manage";
export const templatesTag = (orgId: string) => orgTag(orgId, "notify", "templates");

export type TemplateSummary = { id: string; name: string; subject: string; format: TemplateFormat; updatedAt: string };
export type Template = TemplateSummary & { body: string; revision: number };

const clean = (t: { format: TemplateFormat; body: string }) => (t.format === "html" ? sanitizeEmailHtml(t.body) : t.body);

/** All of the organization's templates, most recently changed first. Every member may read them. */
export async function listTemplates(ctx: AuthContext, page: { cursor?: string; limit: number }): Promise<Page<TemplateSummary>> {
  let query = ctx.db
    .schema("notify")
    .from("email_templates")
    .select("id, name, subject, format, updated_at")
    .eq("organization_id", ctx.org.id)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(page.limit + 1);
  const after = decodeCursor(page.cursor);
  if (after) query = query.or(`updated_at.lt.${after.sort},and(updated_at.eq.${after.sort},id.lt.${after.id})`);
  const rows = unwrap(await query).map((r) => ({ id: r.id, name: r.name, subject: r.subject, format: r.format as TemplateFormat, updatedAt: r.updated_at }));
  return toPage(rows, page.limit, (r) => ({ sort: r.updatedAt, id: r.id }));
}

/** For pickers (a workflow step's email): id and name only, up to 500. */
export async function templateOptions(ctx: AuthContext): Promise<{ id: string; name: string }[]> {
  return unwrap(await ctx.db.schema("notify").from("email_templates").select("id, name").eq("organization_id", ctx.org.id).order("name").limit(500));
}

export async function getTemplate(ctx: AuthContext, id: string): Promise<Template | null> {
  const r = unwrap(
    await ctx.db.schema("notify").from("email_templates").select("id, name, subject, body, format, revision, updated_at").eq("organization_id", ctx.org.id).eq("id", id).maybeSingle(),
  );
  return r ? { id: r.id, name: r.name, subject: r.subject, body: r.body, format: r.format as TemplateFormat, revision: r.revision, updatedAt: r.updated_at } : null;
}

export async function createTemplate(ctx: AuthContext, input: z.output<typeof templateInput>): Promise<Mutation<{ id: string }>> {
  requirePermission(ctx, MANAGE);
  const { data, error } = await ctx.db
    .schema("notify")
    .from("email_templates")
    .insert({ organization_id: ctx.org.id, name: input.name, subject: input.subject, format: input.format, body: clean(input), created_by: ctx.user.id, updated_by: ctx.user.id })
    .select("id")
    .single();
  if (error) throw error.code === "23505" ? AppError.conflict("A template with that name already exists.") : toAppError(error);
  await audit(ctx, { action: "notify.template_created", entity: "email_template", entityId: data.id });
  return mutation({ id: data.id }, [templatesTag(ctx.org.id)]);
}

export async function updateTemplate(ctx: AuthContext, input: z.output<typeof templateUpdateInput>): Promise<Mutation<{ revision: number }>> {
  requirePermission(ctx, MANAGE);
  const { data, error } = await ctx.db
    .schema("notify")
    .from("email_templates")
    .update({ name: input.name, subject: input.subject, format: input.format, body: clean(input), revision: input.revision + 1, updated_by: ctx.user.id })
    .eq("organization_id", ctx.org.id)
    .eq("id", input.templateId)
    .eq("revision", input.revision)
    .select("revision");
  if (error) throw error.code === "23505" ? AppError.conflict("A template with that name already exists.") : toAppError(error);
  if (!data.length) throw AppError.conflict("Someone else changed this template. Reload it, then make your change again.");
  await audit(ctx, { action: "notify.template_updated", entity: "email_template", entityId: input.templateId });
  return mutation({ revision: data[0]!.revision }, [templatesTag(ctx.org.id)]);
}

export async function deleteTemplate(ctx: AuthContext, input: z.output<typeof templateRef>): Promise<Mutation<null>> {
  requirePermission(ctx, MANAGE);
  const rows = unwrap(await ctx.db.schema("notify").from("email_templates").delete().eq("organization_id", ctx.org.id).eq("id", input.templateId).select("id"));
  if (!rows.length) throw AppError.notFound();
  await audit(ctx, { action: "notify.template_deleted", entity: "email_template", entityId: input.templateId });
  return mutation(null, [templatesTag(ctx.org.id)]);
}
