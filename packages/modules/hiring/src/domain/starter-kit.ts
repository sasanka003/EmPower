import { z } from "zod";
import { STEP_KINDS } from "./workflow";

/** hiring's section of a starter kit, as tooling/export-legacy writes it. */
const kitCriterion = z.object({ description: z.string().trim().min(1).max(2000), marks: z.number().positive().max(1000) });
const kitStep = z.object({
  name: z.string().trim().min(1).max(160),
  kind: z.enum(STEP_KINDS).catch("screening"),
  /** The email template's id in the kit (notify's kit_ref). */
  emailTemplateRef: z.string().max(100).nullish(),
  /** The assessment's slug in the kit. */
  assessmentSlug: z.string().max(100).nullish(),
  guideMd: z.string().max(20_000).default(""),
  criteria: z.array(kitCriterion).max(30).default([]),
});
export const hiringKitSchema = z.object({
  workflows: z
    .array(z.object({ id: z.string().max(100), name: z.string().trim().min(1).max(160), description: z.string().max(2000).default(""), steps: z.array(kitStep).min(1).max(20) }))
    .max(200)
    .default([]),
});
export type KitWorkflow = z.output<typeof hiringKitSchema>["workflows"][number];
