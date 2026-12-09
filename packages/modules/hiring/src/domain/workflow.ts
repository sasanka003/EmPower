import { z } from "zod";

export const STEP_KINDS = ["screening", "assessment", "interview", "offer"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export const STEP_KIND_LABELS: Record<StepKind, string> = { screening: "Screening", assessment: "Assessment", interview: "Interview", offer: "Offer" };
export const MAX_STEPS = 20;

export const criterionSchema = z.object({
  id: z.uuid(),
  description: z.string().trim().min(1, "Describe what to look for.").max(2000),
  marks: z.coerce.number().positive("Give it at least some marks.").max(1000),
});
export type Criterion = z.output<typeof criterionSchema>;

const optionalId = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.uuid().nullable());

export const stepSchema = z
  .object({
    /** Set for a job's existing step, so it keeps its candidates. */
    id: z.uuid().optional(),
    name: z.string().trim().min(1, "Name the step.").max(160),
    kind: z.enum(STEP_KINDS).default("screening"),
    emailTemplateId: optionalId.default(null),
    assessmentId: optionalId.default(null),
    guideMd: z.string().max(20_000).default(""),
    criteria: z.array(criterionSchema).max(30).default([]),
  })
  .superRefine((s, ctx) => {
    if (s.kind === "assessment" && !s.assessmentId) ctx.addIssue({ code: "custom", path: ["assessmentId"], message: `Choose the assessment candidates take in “${s.name}”.` });
  })
  .transform((s) => ({ ...s, assessmentId: s.kind === "assessment" ? s.assessmentId : null }));
export type Step = z.output<typeof stepSchema>;

export const stepsSchema = z
  .array(stepSchema)
  .min(1, "Add at least one step.")
  .max(MAX_STEPS, `A workflow has at most ${MAX_STEPS} steps.`)
  .superRefine((steps, ctx) => {
    const seen = new Set<string>();
    steps.forEach((s, i) => {
      const key = s.name.toLowerCase();
      if (seen.has(key)) ctx.addIssue({ code: "custom", path: [i, "name"], message: `Step ${i + 1} has the same name as an earlier step. Give each step its own name.` });
      seen.add(key);
    });
  });

/** Steps arrive from the editor as JSON in one form field. */
const stepsField = z.preprocess((v) => {
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
}, stepsSchema);

export const workflowInput = z.object({
  name: z.string().trim().min(1, "Name the workflow.").max(160),
  description: z.string().trim().max(2000).default(""),
  steps: stepsField,
});
export const workflowUpdateInput = workflowInput.extend({ workflowId: z.uuid(), archived: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()).default(false) });
export const jobStepsInput = z.object({ jobId: z.uuid(), steps: stepsField });

/** The most marks a step's criteria add up to. */
export const maxMarks = (criteria: readonly Pick<Criterion, "marks">[]) => criteria.reduce((sum, c) => sum + c.marks, 0);
