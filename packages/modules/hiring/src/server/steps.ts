import type { Criterion, Step, StepKind } from "../domain";

/** A step as it's stored (template_steps and job_steps share the columns). */
export type StepRow = {
  id: string;
  position: number;
  name: string;
  kind: string;
  email_template_id: string | null;
  assessment_id: string | null;
  guide_md: string;
  criteria: unknown;
};
export const STEP_COLUMNS = "id, position, name, kind, email_template_id, assessment_id, guide_md, criteria";

export type StepView = { id: string; position: number; name: string; kind: StepKind; emailTemplateId: string | null; assessmentId: string | null; guideMd: string; criteria: Criterion[] };

export function toStep(r: StepRow): StepView {
  return {
    id: r.id,
    position: r.position,
    name: r.name,
    kind: r.kind as StepKind,
    emailTemplateId: r.email_template_id,
    assessmentId: r.assessment_id,
    guideMd: r.guide_md,
    criteria: (Array.isArray(r.criteria) ? r.criteria : []) as Criterion[],
  };
}

/** The JSON hiring.save_template_steps and hiring.save_job_steps take. */
export function stepsJson(steps: readonly Step[]) {
  return steps.map((s) => ({
    id: s.id ?? null,
    name: s.name,
    kind: s.kind,
    emailTemplateId: s.emailTemplateId,
    assessmentId: s.assessmentId,
    guideMd: s.guideMd,
    criteria: s.criteria,
  }));
}
