import { z } from "zod";
import type { SnapshotTask } from "./publish";
import type { QuestionAnswers } from "./taking";

/**
 * Scoring rules, shared by automatic marking, the AI grader and reviewers.
 * The model is never trusted with arithmetic: points are normalized here.
 */

export const VERDICTS = ["met", "partial", "not_met"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** One scored rubric point or question. `id` is the rubric point's or question's id. */
export const pointScoreSchema = z.object({
  id: z.uuid(),
  verdict: z.enum(VERDICTS),
  marks: z.number().min(0),
  evidence: z.string().max(4000).default(""),
  reasoning: z.string().max(2000).default(""),
});
export type PointScore = z.output<typeof pointScoreSchema>;

export const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(n) ? n : 0));

/** What can be scored in a task, in order: rubric points (long) or questions. */
export function scoringPoints(task: Pick<SnapshotTask, "type" | "rubric" | "questions">): { id: string; label: string; marks: number }[] {
  return task.type === "questions"
    ? task.questions.map((q, i) => ({ id: q.id, label: q.prompt.trim() || `Question ${i + 1}`, marks: q.marks }))
    : task.rubric.map((r) => ({ id: r.id, label: r.description, marks: r.marks }));
}

/** Full marks for the correct option, otherwise none. One entry per multiple-choice question. */
export function markMultipleChoice(task: Pick<SnapshotTask, "questions">, answers: QuestionAnswers): PointScore[] {
  return task.questions
    .filter((q) => q.kind === "mcq")
    .map((q) => {
      const chosen = answers[q.id]?.option;
      const label = (id: string | null | undefined) => {
        const o = q.options.find((x) => x.id === id);
        return o ? o.label.trim() || "(a picture)" : undefined;
      };
      const correct = Boolean(chosen) && chosen === q.correctOptionId;
      return {
        id: q.id,
        verdict: correct ? "met" : "not_met",
        marks: correct ? q.marks : 0,
        evidence: label(chosen) ? `Chose: ${label(chosen)}` : "",
        reasoning: !chosen ? "Not answered." : correct ? "Correct option." : `Incorrect. The correct option is "${label(q.correctOptionId) ?? "not set"}".`,
      };
    });
}

/** Every question is multiple choice: marked at once, no AI needed. */
export function isAutoMarked(task: Pick<SnapshotTask, "type" | "questions">): boolean {
  return task.type === "questions" && task.questions.length > 0 && task.questions.every((q) => q.kind === "mcq");
}

/** Tasks the AI grader scores: long tasks with a rubric, and question tasks with short answers. */
export function needsAi(task: Pick<SnapshotTask, "type" | "questions" | "rubric">): boolean {
  return task.type === "long" ? task.rubric.length > 0 : task.questions.some((q) => q.kind === "short");
}

/**
 * One entry per point, in order. Marks are clamped to the point's maximum,
 * `not_met` always scores 0, and points the grader skipped count as not met.
 */
export function normalizePoints(points: readonly { id: string; marks: number }[], graded: readonly Partial<PointScore>[]): PointScore[] {
  const byId = new Map(graded.filter((g) => g.id).map((g) => [g.id!, g]));
  return points.map((p) => {
    const g = byId.get(p.id);
    if (!g?.verdict) return { id: p.id, verdict: "not_met", marks: 0, evidence: "", reasoning: "Not assessed." };
    return {
      id: p.id,
      verdict: g.verdict,
      marks: g.verdict === "not_met" ? 0 : round2(clamp(g.marks ?? 0, 0, p.marks)),
      evidence: (g.evidence ?? "").slice(0, 4000),
      reasoning: (g.reasoning ?? "").slice(0, 2000),
    };
  });
}

export const sumMarks = (points: readonly { marks: number }[]) => round2(points.reduce((s, p) => s + p.marks, 0));

export const manualScoreInput = z.object({
  attemptId: z.uuid(),
  taskId: z.uuid(),
  points: z.array(
    z.object({
      id: z.uuid(),
      marks: z.coerce.number().min(0, "Marks can't be negative."),
      reasoning: z.string().trim().max(2000).default(""),
    }),
  ),
  feedback: z.string().trim().max(4000).default(""),
});

/** The marks a reviewer gave, normalized against the task's points (verdict follows the marks). */
export function toReviewPoints(task: Pick<SnapshotTask, "type" | "rubric" | "questions">, input: z.output<typeof manualScoreInput>["points"]): PointScore[] {
  const given = new Map(input.map((p) => [p.id, p]));
  return scoringPoints(task).map((p) => {
    const g = given.get(p.id);
    const marks = round2(clamp(g?.marks ?? 0, 0, p.marks));
    return { id: p.id, verdict: marks === 0 ? "not_met" : marks >= p.marks ? "met" : "partial", marks, evidence: "", reasoning: g?.reasoning ?? "" };
  });
}
