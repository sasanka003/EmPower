import "server-only";
import { decodeCursor, toPage, type Page } from "@emlynk/core";
import type { AuthContext } from "@emlynk/auth";
import { unwrap } from "@emlynk/auth/server";
import { fullName, getCandidates } from "@emlynk/talent";
import { pointScoreSchema, type AttemptStatus, type PointScore, type QuestionAnswers, type ReviewStatus, type Snapshot } from "../domain";
import { fileNames, imageUrls, versionSnapshot } from "./system";

/** Reads for reviewers. RLS limits every row to orgs where the caller holds assessments.submissions.view. */

export type SubmissionSummary = {
  id: string;
  assessmentId: string;
  assessmentTitle: string;
  candidateId: string;
  candidateName: string;
  status: AttemptStatus;
  reviewStatus: ReviewStatus;
  aiFailed: boolean;
  startedAt: string;
  submittedAt: string | null;
  totalScore: number | null;
  maxScore: number;
};

const SUMMARY = "id, assessment_id, candidate_id, status, review_status, ai_failed, started_at, submitted_at, total_score, max_score, assessment:assessments!inner(title)";

type SummaryRow = {
  id: string;
  assessment_id: string;
  candidate_id: string;
  status: string;
  review_status: string;
  ai_failed: boolean;
  started_at: string;
  submitted_at: string | null;
  total_score: number | null;
  max_score: number;
  assessment: { title: string };
};

async function withNames(ctx: AuthContext, rows: SummaryRow[]): Promise<SubmissionSummary[]> {
  const people = new Map((await getCandidates(ctx, rows.map((r) => r.candidate_id))).map((c) => [c.id, c]));
  return rows.map((r) => {
    const c = people.get(r.candidate_id);
    return {
      id: r.id,
      assessmentId: r.assessment_id,
      assessmentTitle: r.assessment.title,
      candidateId: r.candidate_id,
      // Without talent.candidates.view the name is hidden, not the submission.
      candidateName: c ? fullName(c) : "Candidate",
      status: r.status as AttemptStatus,
      reviewStatus: r.review_status as ReviewStatus,
      aiFailed: r.ai_failed,
      startedAt: r.started_at,
      submittedAt: r.submitted_at,
      totalScore: r.total_score === null ? null : Number(r.total_score),
      maxScore: Number(r.max_score),
    };
  });
}

export type SubmissionFilter = "all" | "to_review" | "in_progress" | "reviewed";

/** Newest first, a page at a time. */
export async function listSubmissions(
  ctx: AuthContext,
  input: { cursor?: string; limit: number; filter: SubmissionFilter; assessmentId?: string },
): Promise<Page<SubmissionSummary>> {
  let query = ctx.db
    .schema("assessments")
    .from("attempts")
    .select(SUMMARY)
    .eq("organization_id", ctx.org.id)
    .order("started_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  if (input.assessmentId) query = query.eq("assessment_id", input.assessmentId);
  if (input.filter === "in_progress") query = query.eq("status", "in_progress");
  if (input.filter === "to_review") query = query.neq("status", "in_progress").neq("review_status", "reviewed");
  if (input.filter === "reviewed") query = query.eq("review_status", "reviewed");
  const after = decodeCursor(input.cursor);
  if (after) query = query.or(`started_at.lt.${after.sort},and(started_at.eq.${after.sort},id.lt.${after.id})`);
  const rows = await withNames(ctx, unwrap(await query) as SummaryRow[]);
  return toPage(rows, input.limit, (r) => ({ sort: r.startedAt, id: r.id }));
}

export type TaskEvaluation = {
  id: string;
  source: "auto" | "ai" | "manual";
  totalMarks: number;
  points: PointScore[];
  feedback: string;
  model: string | null;
  confidence: number | null;
  injectionSuspected: boolean;
  createdAt: string;
};

export type Submission = SubmissionSummary & {
  deadlineAt: string;
  reviewedAt: string | null;
  aiPending: string[];
  snapshot: Snapshot;
  images: Record<string, string>;
  responses: Record<string, { text: string; answers: QuestionAnswers }>;
  files: Record<string, { fileId: string; fileName: string; sizeBytes: number }[]>;
  /** Newest first, per task. The one that counts is the newest manual score, else the newest other. */
  evaluations: Record<string, TaskEvaluation[]>;
  events: { type: string; occurredAt: string; payload: Record<string, unknown> }[];
};

export async function getSubmission(ctx: AuthContext, attemptId: string): Promise<Submission | null> {
  const s = ctx.db.schema("assessments");
  const row = unwrap(
    await s
      .from("attempts")
      .select(`${SUMMARY}, version_id, deadline_at, reviewed_at, ai_pending`)
      .eq("organization_id", ctx.org.id)
      .eq("id", attemptId)
      .maybeSingle(),
  );
  if (!row) return null;
  const [[summary], snapshot, responses, files, evaluations, events] = await Promise.all([
    withNames(ctx, [row as SummaryRow]),
    // The attempt row came through RLS, so its version may be read.
    versionSnapshot(row.version_id),
    s.from("responses").select("task_id, body, answers").eq("attempt_id", attemptId).then(unwrap),
    s.from("response_files").select("task_id, file_id, created_at").eq("attempt_id", attemptId).eq("confirmed", true).order("created_at").then(unwrap),
    s
      .from("evaluations")
      .select("id, task_id, source, total_marks, points, feedback, model, confidence, injection_suspected, created_at")
      .eq("attempt_id", attemptId)
      .order("created_at", { ascending: false })
      .limit(500)
      .then(unwrap),
    s.from("attempt_events").select("type, occurred_at, payload").eq("attempt_id", attemptId).order("occurred_at").limit(1000).then(unwrap),
  ]);

  const names = await fileNames(ctx.org.id, files.map((f) => f.file_id));
  const byTask = <T,>(list: { task_id: string }[], map: (x: never) => T) => {
    const out: Record<string, T[]> = {};
    for (const x of list) (out[x.task_id] ??= []).push(map(x as never));
    return out;
  };

  return {
    ...summary!,
    deadlineAt: row.deadline_at,
    reviewedAt: row.reviewed_at,
    aiPending: row.ai_pending,
    snapshot,
    images: await imageUrls(ctx.org.id, snapshot.images.map((i) => i.fileId)),
    responses: Object.fromEntries(responses.map((r) => [r.task_id, { text: r.body, answers: r.answers as QuestionAnswers }])),
    files: byTask(files, (f: { file_id: string }) => ({ fileId: f.file_id, fileName: names[f.file_id]?.fileName ?? "file", sizeBytes: names[f.file_id]?.sizeBytes ?? 0 })),
    evaluations: byTask(evaluations, (e: (typeof evaluations)[number]) => ({
      id: e.id,
      source: e.source as TaskEvaluation["source"],
      totalMarks: Number(e.total_marks),
      points: pointScoreSchema.array().catch([]).parse(e.points),
      feedback: e.feedback,
      model: e.model,
      confidence: e.confidence === null ? null : Number(e.confidence),
      injectionSuspected: e.injection_suspected,
      createdAt: e.created_at,
    })),
    events: events.map((e) => ({ type: e.type, occurredAt: e.occurred_at, payload: e.payload as Record<string, unknown> })),
  };
}

/** The score that counts for a task: the newest reviewer's, else the newest automatic or AI one. */
export function effectiveEvaluation(list: readonly TaskEvaluation[] | undefined): TaskEvaluation | undefined {
  return list?.find((e) => e.source === "manual") ?? list?.[0];
}
