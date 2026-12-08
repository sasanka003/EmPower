import "server-only";
import type { z } from "zod";
import { AppError, mutation, orgTag, type Mutation } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, toAppError, unwrap } from "@emlynk/auth/server";
import {
  draftFileIds,
  publishProblems,
  slugify,
  toSnapshot,
  type assessmentRef,
  type confirmUploadInput,
  type createAssessmentInput,
  type Draft,
  type prepareUploadInput,
  type publishInput,
  type saveDraftInput,
  type setStatusInput,
  type settingsInput,
} from "../domain";
import { getAssessment, type Assessment } from "./queries";
import { copyFiles, downloadUrl, finishUpload, imageUrls, ownsFiles, prepareUpload, removeAssessmentFiles, type UploadedFile } from "./system";

/** Use cases. Each authorizes itself, so it is safe from any transport (action, API, job). */

export const assessmentsTag = (orgId: string) => orgTag(orgId, "assessments", "assessments");
const assessmentTag = (orgId: string, id: string) => orgTag(orgId, "assessments", "assessments", id);
const tags = (ctx: AuthContext, id: string) => [assessmentsTag(ctx.org.id), assessmentTag(ctx.org.id, id)];

const MANAGE = "assessments.assessments.manage";

async function requireAssessment(ctx: AuthContext, assessmentId: string): Promise<Assessment> {
  const assessment = await getAssessment(ctx, assessmentId);
  if (!assessment) throw AppError.notFound();
  return assessment;
}

/** Inserts with the slug, or slug-2, slug-3… if it's taken. */
async function insertWithFreeSlug(ctx: AuthContext, row: { title: string; draft?: Draft }, base: string): Promise<string> {
  for (let n = 1; n <= 20; n++) {
    const slug = n === 1 ? base : `${base.slice(0, 76)}-${n}`;
    const { data, error } = await ctx.db
      .schema("assessments")
      .from("assessments")
      .insert({ organization_id: ctx.org.id, title: row.title, slug, draft: row.draft ?? {}, created_by: ctx.user.id, updated_by: ctx.user.id })
      .select("id")
      .single();
    if (error?.code === "23505") continue;
    if (error) throw toAppError(error);
    return data.id;
  }
  throw AppError.conflict("Couldn't find a free address for this assessment. Change its title.");
}

export async function createAssessment(ctx: AuthContext, input: z.output<typeof createAssessmentInput>): Promise<Mutation<{ id: string }>> {
  requirePermission(ctx, MANAGE);
  const id = await insertWithFreeSlug(ctx, { title: input.title }, slugify(input.title));
  await audit(ctx, { action: "assessments.created", entity: "assessment", entityId: id });
  return mutation({ id }, [assessmentsTag(ctx.org.id)]);
}

/** Title, address, opening window and AI scoring. Not versioned: they apply at once. */
export async function updateSettings(ctx: AuthContext, input: z.output<typeof settingsInput>): Promise<Mutation<null>> {
  requirePermission(ctx, MANAGE);
  const { data, error } = await ctx.db
    .schema("assessments")
    .from("assessments")
    .update({
      title: input.title,
      slug: input.slug,
      opens_at: input.opensAt,
      closes_at: input.closesAt,
      ai_enabled: input.aiEnabled,
      updated_by: ctx.user.id,
    })
    .eq("organization_id", ctx.org.id)
    .eq("id", input.assessmentId)
    .select("id");
  if (error?.code === "23505") throw AppError.invalid("Another assessment uses that address.", { slug: ["Already in use."] });
  if (error) throw toAppError(error);
  if (!data.length) throw AppError.notFound();
  await audit(ctx, { action: "assessments.settings_updated", entity: "assessment", entityId: input.assessmentId });
  return mutation(null, tags(ctx, input.assessmentId));
}

/**
 * Saves the whole draft if nobody saved since `revision`; returns the new
 * revision. The draft may only name files uploaded for this assessment.
 */
export async function saveDraft(ctx: AuthContext, input: z.output<typeof saveDraftInput>): Promise<Mutation<{ revision: number }>> {
  requirePermission(ctx, MANAGE);
  if (!(await ownsFiles(ctx.org.id, input.assessmentId, draftFileIds(input.draft)))) {
    throw AppError.invalid("A file in this assessment is missing. Remove it and upload it again.");
  }
  const { data, error } = await ctx.db
    .schema("assessments")
    .from("assessments")
    .update({ draft: input.draft, revision: input.revision + 1, updated_by: ctx.user.id })
    .eq("organization_id", ctx.org.id)
    .eq("id", input.assessmentId)
    .eq("revision", input.revision)
    .select("revision");
  if (error) throw toAppError(error);
  if (!data.length) {
    await requireAssessment(ctx, input.assessmentId);
    throw AppError.conflict("Someone else saved this assessment while you were editing. Reload to see their changes.");
  }
  // The list shows "unpublished changes", so it changes too; the editor keeps its own state.
  return mutation({ revision: data[0]!.revision }, [assessmentsTag(ctx.org.id)]);
}

/** Freezes the saved draft (at `revision`) into the next version. */
export async function publishAssessment(ctx: AuthContext, input: z.output<typeof publishInput>): Promise<Mutation<{ version: number }>> {
  requirePermission(ctx, MANAGE);
  const assessment = await requireAssessment(ctx, input.assessmentId);
  if (assessment.revision !== input.revision) {
    throw AppError.conflict("Someone else saved this assessment while you were editing. Reload to see their changes.");
  }
  const problems = publishProblems(assessment.draft);
  if (problems.length) {
    throw AppError.invalid(problems.length === 1 ? problems[0]!.message : `${problems[0]!.message} (and ${problems.length - 1} more)`);
  }
  const rows = unwrap(
    await ctx.db.schema("assessments").rpc("publish_version", {
      p_assessment_id: assessment.id,
      p_revision: input.revision,
      p_snapshot: toSnapshot(assessment.title, assessment.draft),
    }),
  );
  const version = rows[0]!.version_number;
  await audit(ctx, { action: "assessments.published", entity: "assessment", entityId: assessment.id, data: { version } });
  return mutation({ version }, tags(ctx, assessment.id));
}

/** Opens (live) or closes (offline) a published assessment to candidates. */
export async function setStatus(ctx: AuthContext, input: z.output<typeof setStatusInput>): Promise<Mutation<null>> {
  requirePermission(ctx, MANAGE);
  const assessment = await requireAssessment(ctx, input.assessmentId);
  if (assessment.version === null) throw AppError.invalid("Publish the assessment before opening it to candidates.");
  unwrap(
    await ctx.db
      .schema("assessments")
      .from("assessments")
      .update({ status: input.status, updated_by: ctx.user.id })
      .eq("organization_id", ctx.org.id)
      .eq("id", assessment.id),
  );
  await audit(ctx, { action: input.status === "live" ? "assessments.opened" : "assessments.closed", entity: "assessment", entityId: assessment.id });
  return mutation(null, tags(ctx, assessment.id));
}

/** A new, unpublished assessment with the same draft and its own copies of the files. */
export async function duplicateAssessment(ctx: AuthContext, input: z.output<typeof assessmentRef>): Promise<Mutation<{ id: string }>> {
  requirePermission(ctx, MANAGE);
  const source = await requireAssessment(ctx, input.assessmentId);
  const title = `Copy of ${source.title}`.slice(0, 200);
  const id = await insertWithFreeSlug(ctx, { title }, `${source.slug.slice(0, 70)}-copy`);

  const imageIds = new Set(source.draft.images.map((i) => i.fileId));
  const copies = await copyFiles({
    orgId: ctx.org.id,
    fromIds: draftFileIds(source.draft),
    toAssessmentId: id,
    purposeOf: (fileId) => (imageIds.has(fileId) ? "image" : "material"),
  });
  const draft = remapFiles(source.draft, copies);
  unwrap(await ctx.db.schema("assessments").from("assessments").update({ draft }).eq("organization_id", ctx.org.id).eq("id", id));

  await audit(ctx, { action: "assessments.duplicated", entity: "assessment", entityId: id, data: { from: source.id } });
  return mutation({ id }, [assessmentsTag(ctx.org.id)]);
}

/** Swaps file ids for their copies, including `image:<id>` references in markdown. */
function remapFiles(draft: Draft, copies: Map<string, UploadedFile>): Draft {
  const swap = (id: string) => copies.get(id)?.fileId ?? id;
  const markdown = (md: string) => md.replace(/image:([0-9a-f-]{36})/gi, (_, id: string) => `image:${swap(id.toLowerCase())}`);
  return {
    ...draft,
    guidelinesMd: markdown(draft.guidelinesMd),
    images: draft.images.map((i) => ({ ...i, fileId: swap(i.fileId) })),
    tasks: draft.tasks.map((t) => ({
      ...t,
      descriptionMd: markdown(t.descriptionMd),
      materials: t.materials.map((m) => ({ ...m, fileId: swap(m.fileId) })),
      questions: t.questions.map((q) => ({
        ...q,
        images: q.images.map((i) => ({ ...i, id: swap(i.id) })),
        options: q.options.map((o) => ({ ...o, imageId: o.imageId ? swap(o.imageId) : null })),
      })),
    })),
  };
}

/** Only never-published assessments can be deleted; published ones are taken offline instead. */
export async function deleteAssessment(ctx: AuthContext, input: z.output<typeof assessmentRef>): Promise<Mutation<null>> {
  requirePermission(ctx, MANAGE);
  const assessment = await requireAssessment(ctx, input.assessmentId);
  if (assessment.version !== null) throw AppError.invalid("Published assessments can't be deleted. Take it offline instead.");
  const deleted = unwrap(
    await ctx.db.schema("assessments").from("assessments").delete().eq("organization_id", ctx.org.id).eq("id", assessment.id).select("id"),
  );
  if (!deleted.length) throw AppError.notFound();
  await removeAssessmentFiles(ctx.org.id, draftFileIds(assessment.draft));
  await audit(ctx, { action: "assessments.deleted", entity: "assessment", entityId: assessment.id, data: { title: assessment.title } });
  return mutation(null, tags(ctx, assessment.id));
}

/** Step 1 of an upload: a signed URL the browser sends the file to. */
export async function startUpload(
  ctx: AuthContext,
  input: z.output<typeof prepareUploadInput>,
): Promise<Mutation<{ fileId: string; url: string }>> {
  requirePermission(ctx, MANAGE);
  await requireAssessment(ctx, input.assessmentId);
  const upload = await prepareUpload({ orgId: ctx.org.id, ...input, createdBy: ctx.user.id });
  return mutation(upload);
}

/** Step 2: the file arrived; check it and describe it for the draft. */
export async function completeUpload(
  ctx: AuthContext,
  input: z.output<typeof confirmUploadInput>,
): Promise<Mutation<UploadedFile & { url: string | null }>> {
  requirePermission(ctx, MANAGE);
  await requireAssessment(ctx, input.assessmentId);
  const file = await finishUpload({ orgId: ctx.org.id, ...input });
  // Images are shown in the editor straight away.
  const url = input.purpose === "image" ? ((await imageUrls(ctx.org.id, [file.fileId]))[file.fileId] ?? null) : null;
  return mutation({ ...file, url });
}

/** A download link for one of the draft's materials. */
export async function materialLink(ctx: AuthContext, input: { assessmentId: string; fileId: string }): Promise<Mutation<{ url: string }>> {
  requirePermission(ctx, "assessments.assessments.view");
  const assessment = await requireAssessment(ctx, input.assessmentId);
  if (!assessment.draft.tasks.some((t) => t.materials.some((m) => m.fileId === input.fileId))) throw AppError.notFound();
  return mutation({ url: await downloadUrl(ctx.org.id, input.fileId) });
}
