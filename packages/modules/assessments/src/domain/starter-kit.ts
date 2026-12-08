import { z } from "zod";
import { draftFileIds, draftSchema, type Draft } from "./draft";

/**
 * Assessments' section of a starter kit. Drafts refer to kit files by the
 * kit's file ids; the import copies each file into the organization and
 * swaps the ids (remapDraftFiles).
 */
export const kitAssessmentSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  title: z.string().trim().min(1).max(200),
  draft: draftSchema,
});
export const assessmentsKitSchema = z.object({ assessments: z.array(z.unknown()).max(500).default([]) });
export type KitAssessment = z.output<typeof kitAssessmentSchema>;

/** Splits the section into valid assessments and readable problems (one bad entry doesn't stop the rest). */
export function parseKitAssessments(section: unknown): { valid: KitAssessment[]; problems: string[] } {
  const { assessments } = assessmentsKitSchema.parse(section ?? {});
  const valid: KitAssessment[] = [];
  const problems: string[] = [];
  assessments.forEach((raw, i) => {
    const parsed = kitAssessmentSchema.safeParse(raw);
    if (parsed.success) valid.push(parsed.data);
    else {
      const title = (raw as { title?: unknown } | null)?.title;
      problems.push(`${typeof title === "string" ? title : `Assessment ${i + 1}`}: ${parsed.error.issues[0]?.message ?? "invalid"} (${parsed.error.issues[0]?.path.join(".")})`);
    }
  });
  return { valid, problems };
}

/** Kit files the draft needs that the kit doesn't have. */
export function missingKitFiles(draft: Draft, kitFileIds: ReadonlySet<string>): string[] {
  return draftFileIds(draft).filter((id) => !kitFileIds.has(id));
}
