import { z } from "zod";
import { emailSchema } from "@emlynk/core";
import type { Snapshot, SnapshotTask } from "./publish";

/**
 * Taking an assessment: what a candidate may send while an attempt is open,
 * and how much of it counts as an answer. Pure, so the browser, the server
 * and the tests all agree.
 */

export const ATTEMPT_STATUSES = ["in_progress", "submitted", "auto_submitted"] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

export const REVIEW_STATUSES = ["pending_ai", "pending_review", "reviewed"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** Must match assessments.grace_seconds() in SQL. */
export const GRACE_SECONDS = 30;
export const MAX_WRITTEN = 50_000;
export const MAX_SHORT_ANSWER = 2_000;

/** Answers to a question task, by question id. */
export const questionAnswersSchema = z.record(
  z.uuid(),
  z.object({ text: z.string().max(MAX_SHORT_ANSWER).optional(), option: z.uuid().optional() }),
);
export type QuestionAnswers = z.output<typeof questionAnswersSchema>;

const attemptId = z.uuid();
const taskId = z.uuid();

export const saveResponseInput = z.union([
  z.object({ attemptId, taskId, text: z.string().max(MAX_WRITTEN) }),
  z.object({ attemptId, taskId, answers: questionAnswersSchema }),
]);
export type SaveResponseInput = z.input<typeof saveResponseInput>;

export const startAttemptInput = z.object({
  assessmentId: z.uuid(),
  consent: z.literal(["on", true], { error: "Confirm you've read the guidelines." }),
});

export const attemptRef = z.object({ attemptId });

export const PROCTOR_EVENTS = ["tab_hidden", "tab_visible", "blur", "focus", "paste"] as const;

export const recordEventsInput = z.object({
  attemptId,
  events: z
    .array(
      z.object({
        type: z.enum(PROCTOR_EVENTS),
        at: z.iso.datetime(),
        payload: z.record(z.string().max(40), z.union([z.string().max(100), z.number()])).optional(),
      }),
    )
    .max(100),
});

export const responseUploadInput = z.object({ attemptId, taskId, fileName: z.string().min(1).max(255), sizeBytes: z.number().int().nonnegative() });
export const responseFileInput = z.object({ attemptId, fileId: z.uuid() });
export const materialInput = z.object({ attemptId, fileId: z.uuid() });

/** Staff: invite someone, by email, to take an assessment. */
export const inviteInput = z.object({
  assessmentId: z.uuid(),
  firstName: z.string().trim().min(1, "Enter a first name.").max(100),
  lastName: z.string().trim().max(100).default(""),
  email: emailSchema,
});
export type InviteInput = z.input<typeof inviteInput>;

/**
 * Keeps only answers to this task's questions, each in the shape its kind
 * takes, and only options that exist. Returns null when the task has no
 * questions (so the request was for the wrong task).
 */
export function cleanAnswers(task: Pick<SnapshotTask, "type" | "questions">, answers: QuestionAnswers): QuestionAnswers | null {
  if (task.type !== "questions") return null;
  const clean: QuestionAnswers = {};
  for (const q of task.questions) {
    const a = answers[q.id];
    if (!a) continue;
    if (q.kind === "short" && a.text !== undefined) clean[q.id] = { text: a.text };
    if (q.kind === "mcq" && a.option && q.options.some((o) => o.id === a.option)) clean[q.id] = { option: a.option };
  }
  return clean;
}

export function isWritable(attempt: { status: AttemptStatus; deadlineAt: string }, now = Date.now()): boolean {
  return attempt.status === "in_progress" && now <= Date.parse(attempt.deadlineAt) + GRACE_SECONDS * 1000;
}

type Answerable = Pick<SnapshotTask, "type" | "writtenEnabled" | "uploads"> & { questions: readonly { id: string }[] };

export function unansweredCount(task: Pick<Answerable, "questions">, answers: QuestionAnswers | undefined): number {
  return task.questions.filter((q) => {
    const a = answers?.[q.id];
    return !a?.option && !a?.text?.trim();
  }).length;
}

/** Why a task still looks unfinished, or null. Shown before submitting; never blocks it. */
export function incompleteReason(task: Answerable, state: { text?: string; answers?: QuestionAnswers; files: number }): string | null {
  if (task.type === "questions") {
    const open = unansweredCount(task, state.answers);
    return open ? `${open} of ${task.questions.length} questions unanswered` : null;
  }
  if (task.uploads.enabled && task.uploads.required && state.files === 0) return "a required file isn't uploaded";
  if (task.writtenEnabled && !state.text?.trim() && state.files === 0) return "no answer yet";
  if (!task.writtenEnabled && state.files === 0) return "no file uploaded";
  return null;
}

/** "1 h 30 min", "2 hours", "45 minutes" */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h} h ${m} min`;
  if (h) return `${h} hour${h > 1 ? "s" : ""}`;
  return `${m} minute${m === 1 ? "" : "s"}`;
}

/** "8 Dec 2026, 14:05" in the organization's time zone and locale, always 24-hour. */
export function formatInZone(iso: string, org: { timeZone: string; locale: string }): string {
  return new Intl.DateTimeFormat(org.locale, { dateStyle: "medium", timeStyle: "short", hourCycle: "h23", timeZone: org.timeZone }).format(new Date(iso));
}

/** "10 marks", "1 mark", "7.5 marks" */
export function formatMarks(marks: number): string {
  const value = Math.round(marks * 100) / 100;
  return `${value} mark${value === 1 ? "" : "s"}`;
}

/** Whether a candidate may open the assessment now (it may still have an attempt to finish or see). */
export function availability(a: { status: string; opensAt: string | null; closesAt: string | null; hasVersion: boolean }, now = Date.now()) {
  if (!a.hasVersion || a.status !== "live") return { open: false as const, reason: "closed" as const };
  if (a.opensAt && Date.parse(a.opensAt) > now) return { open: false as const, reason: "not_open" as const };
  if (a.closesAt && Date.parse(a.closesAt) <= now) return { open: false as const, reason: "closed" as const };
  return { open: true as const };
}

export type CandidateTaskState = { text: string; answers: QuestionAnswers; files: { fileId: string; fileName: string; sizeBytes: number }[] };

/** Task ids of the snapshot, for checking what a request names. */
export function findTask(snapshot: Pick<Snapshot, "tasks">, id: string): SnapshotTask | undefined {
  return snapshot.tasks.find((t) => t.id === id);
}
