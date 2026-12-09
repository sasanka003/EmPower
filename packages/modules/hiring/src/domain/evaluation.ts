import { z } from "zod";
import type { Criterion } from "./workflow";

export const evaluationInput = z.object({
  applicationId: z.uuid(),
  stepId: z.uuid(),
  scores: z.preprocess(
    (v) => (typeof v === "string" ? JSON.parse(v) : v),
    z.array(z.object({ criterionId: z.uuid(), marks: z.number().min(0), note: z.string().trim().max(2000).default("") })).max(30),
  ),
  notes: z.string().trim().max(4000).default(""),
});
export type EvaluationScore = z.output<typeof evaluationInput>["scores"][number];

/**
 * Checks an evaluation against the step's criteria and adds it up. Marks for a
 * criterion the step no longer has are dropped; marks above a criterion's
 * maximum are refused.
 */
export function totalEvaluation(criteria: readonly Criterion[], scores: readonly EvaluationScore[]): { scores: EvaluationScore[]; total: number; maxTotal: number } | { error: string } {
  const byId = new Map(criteria.map((c) => [c.id, c]));
  const kept: EvaluationScore[] = [];
  for (const s of scores) {
    const c = byId.get(s.criterionId);
    if (!c) continue;
    if (s.marks > c.marks) return { error: `“${c.description.slice(0, 60)}” is out of ${c.marks}.` };
    kept.push(s);
  }
  return { scores: kept, total: kept.reduce((sum, s) => sum + s.marks, 0), maxTotal: criteria.reduce((sum, c) => sum + c.marks, 0) };
}

/** The average of several evaluators' percentages, or null with none. */
export function averagePercent(evaluations: readonly { total: number; maxTotal: number }[]): number | null {
  const rated = evaluations.filter((e) => e.maxTotal > 0);
  if (!rated.length) return null;
  return Math.round((rated.reduce((sum, e) => sum + e.total / e.maxTotal, 0) / rated.length) * 100);
}
