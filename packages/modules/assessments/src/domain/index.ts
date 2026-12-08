import { z } from "zod";
import { IMAGE_KINDS } from "@emlynk/files/domain";
import { draftSchema, UPLOAD_KIND_IDS } from "./draft";

/**
 * Pure rules and input schemas: no I/O, so they run anywhere, including the
 * mobile app and unit tests.
 */
export * from "./draft";
export * from "./publish";
export * from "./taking";
export * from "./scoring";
export * from "./grading";

export const ASSESSMENT_STATUSES = ["draft", "live", "offline"] as const;
export type AssessmentStatus = (typeof ASSESSMENT_STATUSES)[number];

export function tidyTitle(title: string): string {
  return title.trim().replace(/\s+/g, " ");
}

/** "Frontend Engineer – Take-home!" → "frontend-engineer-take-home". */
export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "assessment";
}

const title = z.string().transform(tidyTitle).pipe(z.string().min(1, "Enter a title.").max(200));
const assessmentId = z.uuid();

export const assessmentSlug = z
  .string()
  .trim()
  .toLowerCase()
  .max(80, "Keep it to 80 characters.")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens.");

/** A datetime-local value converted to ISO by the browser, or blank for none. */
const when = z
  .union([z.literal(""), z.iso.datetime({ offset: true })])
  .nullish()
  .transform((v) => v || null);

export const createAssessmentInput = z.object({ title });
export type CreateAssessmentInput = z.input<typeof createAssessmentInput>;

export const assessmentRef = z.object({ assessmentId });

export const settingsInput = z
  .object({
    assessmentId,
    title,
    slug: assessmentSlug,
    opensAt: when,
    closesAt: when,
    aiEnabled: z.union([z.boolean(), z.literal("on"), z.literal("")]).optional().transform((v) => v === true || v === "on"),
  })
  .refine((v) => !v.opensAt || !v.closesAt || v.closesAt > v.opensAt, { path: ["closesAt"], message: "Close it after it opens." });

export const saveDraftInput = z.object({
  assessmentId,
  /** The revision the editor started from; saving fails if someone saved since. */
  revision: z.number().int().positive(),
  draft: draftSchema,
});

export const publishInput = z.object({ assessmentId, revision: z.number().int().positive() });

export const setStatusInput = z.object({ assessmentId, status: z.enum(["live", "offline"]) });

export const UPLOAD_PURPOSES = ["material", "image"] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

/** What staff may upload into an assessment, by purpose. */
export const UPLOAD_POLICIES: Record<UploadPurpose, { allowedKinds: readonly string[]; maxBytes: number }> = {
  material: { allowedKinds: UPLOAD_KIND_IDS, maxBytes: 50 * 1024 * 1024 },
  image: { allowedKinds: IMAGE_KINDS, maxBytes: 10 * 1024 * 1024 },
};

export const prepareUploadInput = z.object({
  assessmentId,
  purpose: z.enum(UPLOAD_PURPOSES),
  fileName: z.string().min(1).max(255),
  sizeBytes: z.number().int().nonnegative(),
});

export const confirmUploadInput = z.object({ assessmentId, purpose: z.enum(UPLOAD_PURPOSES), fileId: z.uuid() });
export * from "./starter-kit";
