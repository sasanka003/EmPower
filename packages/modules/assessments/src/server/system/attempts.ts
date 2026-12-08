import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { AppError } from "@emlynk/core";
import { createServiceClient } from "@emlynk/db/service";
import { toAppError, unwrap } from "@emlynk/auth/server";
import { parseSnapshot, type AttemptStatus, type QuestionAnswers, type ReviewStatus, type Snapshot } from "../../domain";

/**
 * Attempts, read and written with the service role. Candidates have no
 * row-level access to assessments (versions hold the answers), so every
 * function here names the organization and, for the portal, the candidate.
 */

export const db = () => createServiceClient().schema("assessments");

/** A version never changes once published, so it is cached for as long as Next keeps it. */
export async function versionSnapshot(versionId: string): Promise<Snapshot> {
  "use cache";
  cacheLife("days");
  cacheTag(`assessments-version:${versionId}`);
  const row = unwrap(await db().from("versions").select("snapshot").eq("id", versionId).single());
  return parseSnapshot(row.snapshot);
}

export type AttemptRow = {
  id: string;
  orgId: string;
  assessmentId: string;
  versionId: string;
  candidateId: string;
  status: AttemptStatus;
  reviewStatus: ReviewStatus;
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
  aiPending: string[];
};

const ATTEMPT = "id, organization_id, assessment_id, version_id, candidate_id, status, review_status, started_at, deadline_at, submitted_at, ai_pending";

type Row = {
  id: string;
  organization_id: string;
  assessment_id: string;
  version_id: string;
  candidate_id: string;
  status: string;
  review_status: string;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  ai_pending: string[];
};

const toAttempt = (r: Row): AttemptRow => ({
  id: r.id,
  orgId: r.organization_id,
  assessmentId: r.assessment_id,
  versionId: r.version_id,
  candidateId: r.candidate_id,
  status: r.status as AttemptStatus,
  reviewStatus: r.review_status as ReviewStatus,
  startedAt: r.started_at,
  deadlineAt: r.deadline_at,
  submittedAt: r.submitted_at,
  aiPending: r.ai_pending,
});

/** Any attempt, for background jobs. */
export async function getAttempt(attemptId: string): Promise<AttemptRow | null> {
  const row = unwrap(await db().from("attempts").select(ATTEMPT).eq("id", attemptId).maybeSingle());
  return row ? toAttempt(row) : null;
}

/** The candidate's own attempt, or null (another candidate's attempt looks the same as a missing one). */
export async function getCandidateAttempt(orgId: string, candidateId: string, attemptId: string): Promise<AttemptRow | null> {
  const row = unwrap(
    await db().from("attempts").select(ATTEMPT).eq("organization_id", orgId).eq("candidate_id", candidateId).eq("id", attemptId).maybeSingle(),
  );
  return row ? toAttempt(row) : null;
}

export type SavedWork = {
  responses: Record<string, { text: string; answers: QuestionAnswers }>;
  files: Record<string, { fileId: string; fileName: string; sizeBytes: number }[]>;
};

/** What the candidate saved, by task: written answers, question answers and confirmed files. */
export async function savedWork(attemptId: string): Promise<SavedWork> {
  const [responses, files] = await Promise.all([
    db().from("responses").select("task_id, body, answers").eq("attempt_id", attemptId),
    db().from("response_files").select("task_id, file_id, created_at").eq("attempt_id", attemptId).eq("confirmed", true).order("created_at"),
  ]);
  const fileRows = unwrap(files);
  const names = fileRows.length
    ? unwrap(await createServiceClient().schema("files").from("objects").select("id, file_name, size_bytes").in("id", fileRows.map((f) => f.file_id)))
    : [];
  const byId = new Map(names.map((n) => [n.id, n]));
  const work: SavedWork = { responses: {}, files: {} };
  for (const r of unwrap(responses)) work.responses[r.task_id] = { text: r.body, answers: r.answers as QuestionAnswers };
  for (const f of fileRows) {
    const meta = byId.get(f.file_id);
    if (!meta) continue;
    (work.files[f.task_id] ??= []).push({ fileId: f.file_id, fileName: meta.file_name, sizeBytes: Number(meta.size_bytes) });
  }
  return work;
}

/** Thrown when a write arrives after the deadline (plus grace), or after submitting. */
export class AttemptClosedError extends AppError {
  constructor() {
    super("conflict", "Time is up. Your saved work has been submitted.");
  }
}

/** Database errors from the taking functions, with 55000 (time is up) as its own error. */
export function takingError(error: { code?: string; message: string }): AppError {
  if (error.code === "55000") return new AttemptClosedError();
  if (error.code === "22023") return AppError.invalid("This assessment isn't open.");
  return toAppError(error);
}

/** Submits the attempt (once). True when this call submitted it. */
export async function submit(attemptId: string, auto: boolean): Promise<boolean> {
  const { data, error } = await db().rpc("submit_attempt", { p_attempt_id: attemptId, p_auto: auto });
  if (error) throw takingError(error);
  return data;
}
