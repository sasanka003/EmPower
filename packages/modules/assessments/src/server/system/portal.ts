import "server-only";
import { AppError, toPage, decodeCursor, type Page } from "@emlynk/core";
import { unwrap } from "@emlynk/auth/server";
import { confirmUpload, createUpload, removeFiles, signedUrl, signedUrls } from "@emlynk/files/system";
import {
  availability,
  cleanAnswers,
  findTask,
  isWritable,
  toCandidateView,
  type AttemptStatus,
  type CandidateView,
  type QuestionAnswers,
} from "../../domain";
import { db, getCandidateAttempt, savedWork, submit, takingError, versionSnapshot, type AttemptRow, type SavedWork } from "./attempts";

/**
 * The candidate portal's side of assessments. `who` always comes from the
 * portal session (talent's getPortalCandidateForAction / requirePortalCandidate),
 * never from the browser.
 */
export type Who = { orgId: string; candidateId: string };

export type PortalAssessmentState = "not_open" | "open" | "in_progress" | "submitted" | "closed";

export type PortalAssessmentItem = {
  assessmentId: string;
  title: string;
  durationMinutes: number;
  invitedAt: string;
  state: PortalAssessmentState;
  deadlineAt: string | null;
  submittedAt: string | null;
};

type AssessmentRow = {
  id: string;
  status: string;
  opens_at: string | null;
  closes_at: string | null;
  current_version_id: string | null;
};

function stateOf(a: AssessmentRow, attempt: { status: AttemptStatus; deadlineAt: string } | undefined, now = Date.now()): PortalAssessmentState {
  if (attempt) return isWritable(attempt, now) ? "in_progress" : "submitted";
  const open = availability({ status: a.status, opensAt: a.opens_at, closesAt: a.closes_at, hasVersion: Boolean(a.current_version_id) }, now);
  return open.open ? "open" : open.reason;
}

/** The candidate's invitations, newest first, with where each one stands. */
export async function listCandidateAssessments(who: Who, page: { cursor?: string; limit: number }): Promise<Page<PortalAssessmentItem>> {
  let query = db()
    .from("invites")
    .select("assessment_id, created_at, assessment:assessments!inner(id, status, opens_at, closes_at, current_version_id)")
    .eq("organization_id", who.orgId)
    .eq("candidate_id", who.candidateId)
    .order("created_at", { ascending: false })
    .order("assessment_id", { ascending: false })
    .limit(page.limit + 1);
  const after = decodeCursor(page.cursor);
  if (after) query = query.or(`created_at.lt.${after.sort},and(created_at.eq.${after.sort},assessment_id.lt.${after.id})`);
  const invites = unwrap(await query);
  const ids = invites.map((i) => i.assessment_id);
  const attempts = ids.length
    ? unwrap(await db().from("attempts").select("assessment_id, version_id, status, deadline_at, submitted_at").eq("candidate_id", who.candidateId).in("assessment_id", ids))
    : [];
  const attemptOf = new Map(attempts.map((a) => [a.assessment_id, a]));

  const items = await Promise.all(
    invites.map(async (i): Promise<PortalAssessmentItem | null> => {
      const a = i.assessment as AssessmentRow;
      const attempt = attemptOf.get(i.assessment_id);
      const versionId = attempt?.version_id ?? a.current_version_id;
      if (!versionId) return null;
      const snapshot = await versionSnapshot(versionId);
      return {
        assessmentId: a.id,
        title: snapshot.title,
        durationMinutes: snapshot.durationMinutes,
        invitedAt: i.created_at,
        state: stateOf(a, attempt && { status: attempt.status as AttemptStatus, deadlineAt: attempt.deadline_at }),
        deadlineAt: attempt?.deadline_at ?? null,
        submittedAt: attempt?.submitted_at ?? null,
      };
    }),
  );
  const visible = items.filter((x): x is PortalAssessmentItem => x !== null);
  return toPage(visible, page.limit, (x) => ({ sort: x.invitedAt, id: x.assessmentId }));
}

export type PortalAssessment = {
  assessmentId: string;
  state: PortalAssessmentState;
  closesAt: string | null;
  view: CandidateView;
  /** Hour-long links for the pictures in the guidelines and tasks. */
  images: Record<string, string>;
  attempt: (Pick<AttemptRow, "id" | "status" | "startedAt" | "deadlineAt" | "submittedAt">) | null;
};

/** One assessment the candidate was invited to, as they may see it. Null when not invited (or not theirs). */
export async function getCandidateAssessment(who: Who, assessmentId: string): Promise<PortalAssessment | null> {
  const invite = unwrap(
    await db()
      .from("invites")
      .select("assessment:assessments!inner(id, status, opens_at, closes_at, current_version_id)")
      .eq("organization_id", who.orgId)
      .eq("candidate_id", who.candidateId)
      .eq("assessment_id", assessmentId)
      .maybeSingle(),
  );
  if (!invite) return null;
  const a = invite.assessment as AssessmentRow;
  const attemptRow = unwrap(
    await db()
      .from("attempts")
      .select("id, version_id, status, started_at, deadline_at, submitted_at")
      .eq("organization_id", who.orgId)
      .eq("candidate_id", who.candidateId)
      .eq("assessment_id", assessmentId)
      .maybeSingle(),
  );
  const versionId = attemptRow?.version_id ?? a.current_version_id;
  if (!versionId) return null;
  const snapshot = await versionSnapshot(versionId);
  const attempt = attemptRow && {
    id: attemptRow.id,
    status: attemptRow.status as AttemptStatus,
    startedAt: attemptRow.started_at,
    deadlineAt: attemptRow.deadline_at,
    submittedAt: attemptRow.submitted_at,
  };
  return {
    assessmentId,
    state: stateOf(a, attempt ?? undefined),
    closesAt: a.closes_at,
    view: toCandidateView(snapshot),
    images: await signedUrls(who.orgId, snapshot.images.map((i) => i.fileId), { expiresIn: 60 * 60 }),
    attempt,
  };
}

/** Starts the attempt (or returns the one already started). */
export async function startAttempt(who: Who, assessmentId: string, userAgent: string | null): Promise<string> {
  const { data, error } = await db().rpc("start_attempt", {
    p_org: who.orgId,
    p_assessment_id: assessmentId,
    p_candidate_id: who.candidateId,
    p_user_agent: userAgent ?? undefined,
  });
  if (error) throw takingError(error);
  return data;
}

/** The candidate's open attempt with its version. Past the deadline, it is submitted on the spot. */
async function openAttempt(who: Who, attemptId: string) {
  const attempt = await getCandidateAttempt(who.orgId, who.candidateId, attemptId);
  if (!attempt) throw AppError.notFound();
  if (!isWritable(attempt)) {
    if (attempt.status === "in_progress") await submit(attempt.id, true);
    throw takingError({ code: "55000", message: "closed" });
  }
  return { attempt, snapshot: await versionSnapshot(attempt.versionId) };
}

/** What the taking page needs: the attempt, the questions (without answers) and what was saved. */
export async function getTakingState(who: Who, attemptId: string): Promise<{ attempt: AttemptRow; view: CandidateView; images: Record<string, string>; work: SavedWork } | null> {
  const attempt = await getCandidateAttempt(who.orgId, who.candidateId, attemptId);
  if (!attempt) return null;
  const snapshot = await versionSnapshot(attempt.versionId);
  const [work, images] = await Promise.all([savedWork(attempt.id), signedUrls(who.orgId, snapshot.images.map((i) => i.fileId), { expiresIn: 60 * 60 * 6 })]);
  return { attempt, view: toCandidateView(snapshot), images, work };
}

/** Autosave of one task. */
export async function saveResponse(who: Who, input: { attemptId: string; taskId: string } & ({ text: string } | { answers: QuestionAnswers })): Promise<void> {
  const { attempt, snapshot } = await openAttempt(who, input.attemptId);
  const task = findTask(snapshot, input.taskId);
  if (!task) throw AppError.notFound("That task isn't in this assessment.");
  let body: string | null = null;
  let answers: QuestionAnswers | null = null;
  if ("text" in input) {
    if (task.type !== "long" || !task.writtenEnabled) throw AppError.invalid("This task has no written answer.");
    body = input.text;
  } else {
    answers = cleanAnswers(task, input.answers);
    if (!answers) throw AppError.invalid("This task has no questions.");
  }
  const { error } = await db().rpc("save_response", {
    p_attempt_id: attempt.id,
    p_candidate_id: who.candidateId,
    p_task_id: task.id,
    p_body: body as string,
    p_answers: answers as never,
  });
  if (error) throw takingError(error);
}

/** Proctoring signals for reviewers. Timestamps are clamped into the attempt so they can't be forged far off. */
export async function recordEvents(who: Who, attemptId: string, events: { type: string; at: string; payload?: Record<string, string | number> }[]): Promise<void> {
  if (!events.length) return;
  const { attempt } = await openAttempt(who, attemptId);
  const start = Date.parse(attempt.startedAt);
  const end = Date.now();
  unwrap(
    await db()
      .from("attempt_events")
      .insert(
        events.map((e) => ({
          organization_id: who.orgId,
          attempt_id: attempt.id,
          type: e.type,
          payload: e.payload ?? {},
          occurred_at: new Date(Math.min(end, Math.max(start, Date.parse(e.at)))).toISOString(),
        })),
      ),
  );
}

const uploadScope = (a: AttemptRow) => [a.assessmentId, "responses", a.id];
const policyOf = (uploads: { kinds: string[]; maxFileMb: number }) => ({ allowedKinds: uploads.kinds, maxBytes: uploads.maxFileMb * 1024 * 1024 });

/** Step 1 of a candidate upload: checks the task's rules and returns a signed URL. */
export async function prepareResponseUpload(who: Who, input: { attemptId: string; taskId: string; fileName: string; sizeBytes: number }) {
  const { attempt, snapshot } = await openAttempt(who, input.attemptId);
  const task = findTask(snapshot, input.taskId);
  if (!task?.uploads.enabled) throw AppError.invalid("This task doesn't take files.");
  // Confirmed files, plus uploads started in the last 10 minutes that may still finish.
  const { count } = await db()
    .from("response_files")
    .select("file_id", { count: "exact", head: true })
    .eq("attempt_id", attempt.id)
    .eq("task_id", task.id)
    .or(`confirmed.eq.true,created_at.gt.${new Date(Date.now() - 10 * 60_000).toISOString()}`);
  if ((count ?? 0) >= task.uploads.maxFiles) {
    throw AppError.invalid(`You can upload up to ${task.uploads.maxFiles} file${task.uploads.maxFiles === 1 ? "" : "s"} for this task. Remove one first.`);
  }
  const upload = await createUpload({
    orgId: who.orgId,
    module: "assessments",
    scope: uploadScope(attempt),
    fileName: input.fileName,
    sizeBytes: input.sizeBytes,
    policy: policyOf(task.uploads),
  });
  unwrap(await db().from("response_files").insert({ file_id: upload.fileId, organization_id: who.orgId, attempt_id: attempt.id, task_id: task.id }));
  return { fileId: upload.fileId, url: upload.url };
}

/** Step 2: checks the bytes against the task's rules and counts the file as part of the answer. */
export async function confirmResponseUpload(who: Who, input: { attemptId: string; fileId: string }) {
  const { attempt, snapshot } = await openAttempt(who, input.attemptId);
  const row = unwrap(await db().from("response_files").select("task_id").eq("attempt_id", attempt.id).eq("file_id", input.fileId).maybeSingle());
  const task = row && findTask(snapshot, row.task_id);
  if (!task) throw AppError.notFound("Upload not found.");
  const file = await confirmUpload({ orgId: who.orgId, module: "assessments", fileId: input.fileId, policy: policyOf(task.uploads) });
  unwrap(await db().from("response_files").update({ confirmed: true }).eq("file_id", file.id).eq("attempt_id", attempt.id));
  return { fileId: file.id, fileName: file.fileName, sizeBytes: file.sizeBytes };
}

export async function removeResponseFile(who: Who, input: { attemptId: string; fileId: string }): Promise<void> {
  const { attempt } = await openAttempt(who, input.attemptId);
  const row = unwrap(await db().from("response_files").select("file_id").eq("attempt_id", attempt.id).eq("file_id", input.fileId).maybeSingle());
  if (!row) return;
  await removeFiles(who.orgId, [row.file_id]); // the row goes with the file (on delete cascade)
}

/** A one-minute download link for a task's material, while the candidate can see the task. */
export async function materialUrl(who: Who, input: { attemptId: string; fileId: string }): Promise<string> {
  const attempt = await getCandidateAttempt(who.orgId, who.candidateId, input.attemptId);
  if (!attempt) throw AppError.notFound();
  const snapshot = await versionSnapshot(attempt.versionId);
  if (!snapshot.tasks.some((t) => t.materials.some((m) => m.fileId === input.fileId))) throw AppError.notFound();
  return signedUrl(who.orgId, input.fileId, { download: true });
}

/** The candidate presses Submit (or their timer ran out in the browser). */
export async function submitAttempt(who: Who, attemptId: string): Promise<void> {
  const attempt = await getCandidateAttempt(who.orgId, who.candidateId, attemptId);
  if (!attempt) throw AppError.notFound();
  // The database marks it auto-submitted if the deadline has passed.
  await submit(attempt.id, false);
}
