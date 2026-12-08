import "server-only";
import { generateJson, type Part, type TokenUsage } from "@emlynk/ai";
import { logger } from "@emlynk/core";
import { unwrap } from "@emlynk/auth/server";
import { kindForFile } from "@emlynk/files/domain";
import { readFile } from "@emlynk/files/system";
import {
  gradeResponseJsonSchema,
  gradeResponseSchema,
  gradingPrompt,
  gradingRequest,
  isAutoMarked,
  markMultipleChoice,
  normalizePoints,
  PROMPT_VERSION,
  sumMarks,
  systemInstruction,
  type PointScore,
  type QuestionAnswers,
  type Snapshot,
  type SnapshotTask,
} from "../../domain";
import { db, savedWork, type AttemptRow } from "./attempts";

/** Gemini's inline-data budget per task (base64 adds a third; requests are capped near 20 MB). */
const INLINE_BUDGET_BYTES = 12 * 1024 * 1024;
const TEXT_ATTACHMENT_CHARS = 30_000;
const INLINE_KINDS = new Set(["pdf", "png", "jpeg", "gif", "webp"]);

type Evaluation = {
  source: "auto" | "ai";
  points: PointScore[];
  feedback?: string;
  model?: string;
  confidence?: number;
  injectionSuspected?: boolean;
  usage?: TokenUsage;
};

async function storeEvaluation(attempt: AttemptRow, taskId: string, e: Evaluation): Promise<void> {
  const { error } = await db()
    .from("evaluations")
    .insert({
      organization_id: attempt.orgId,
      attempt_id: attempt.id,
      task_id: taskId,
      source: e.source,
      total_marks: sumMarks(e.points),
      points: e.points,
      feedback: (e.feedback ?? "").slice(0, 4000),
      model: e.model ?? null,
      prompt_version: e.source === "ai" ? PROMPT_VERSION : null,
      confidence: e.confidence ?? (e.source === "auto" ? 1 : null),
      injection_suspected: e.injectionSuspected ?? false,
      token_usage: e.usage ?? null,
    });
  // An automatic mark already stored by an earlier delivery of the same job.
  if (error?.code === "23505" && e.source === "auto") return;
  if (error) throw new Error(`evaluation insert failed: ${error.message}`);
}

/** Marks every all-multiple-choice task straight away, AI or not. Safe to run twice. */
export async function autoMark(attempt: AttemptRow, snapshot: Snapshot): Promise<void> {
  const tasks = snapshot.tasks.filter(isAutoMarked);
  if (!tasks.length) return;
  const work = await savedWork(attempt.id);
  for (const task of tasks) {
    await storeEvaluation(attempt, task.id, { source: "auto", points: markMultipleChoice(task, work.responses[task.id]?.answers ?? {}) });
  }
}

/** True when an AI score for the task was stored at or after `since` (an earlier try of this job finished it). */
export async function hasAiScoreSince(attemptId: string, taskId: string, since: string): Promise<boolean> {
  const { count } = await db()
    .from("evaluations")
    .select("id", { count: "exact", head: true })
    .eq("attempt_id", attemptId)
    .eq("task_id", taskId)
    .eq("source", "ai")
    .gte("created_at", since);
  return (count ?? 0) > 0;
}

export async function anyAiScore(attemptId: string): Promise<boolean> {
  const { count } = await db().from("evaluations").select("id", { count: "exact", head: true }).eq("attempt_id", attemptId).eq("source", "ai");
  return (count ?? 0) > 0;
}

export async function requestAiScores(attemptId: string, taskIds: string[]): Promise<void> {
  unwrap(await db().rpc("request_ai_scores", { p_attempt_id: attemptId, p_task_ids: taskIds }));
}

export async function finishAiTask(attemptId: string, taskId: string, failed: boolean): Promise<void> {
  unwrap(await db().rpc("finish_ai_task", { p_attempt_id: attemptId, p_task_id: taskId, p_failed: failed }));
}

type Attachment = { fileName: string; part: Part };

/** PDFs and images go to the model as files, text and code as text; anything else is noted, never guessed. */
async function prepareAttachments(orgId: string, files: { fileId: string; fileName: string; sizeBytes: number }[]) {
  const attachments: Attachment[] = [];
  const notes: string[] = [];
  let budget = INLINE_BUDGET_BYTES;
  for (const f of files) {
    const kind = kindForFile(f.fileName);
    const inline = kind && INLINE_KINDS.has(kind.id);
    const text = kind?.signature === "text";
    if (!inline && !text) {
      notes.push(`"${f.fileName}" (${kind?.label ?? "unknown type"}) can't be read by the AI. Don't assume its contents.`);
      continue;
    }
    if (inline && f.sizeBytes > budget) {
      notes.push(`"${f.fileName}" was too large for the AI to read. Don't assume its contents.`);
      continue;
    }
    try {
      const { file, bytes } = await readFile(orgId, f.fileId);
      if (inline) {
        budget -= bytes.byteLength;
        attachments.push({ fileName: f.fileName, part: { inlineData: { mimeType: file.mime, data: Buffer.from(bytes).toString("base64") } } });
      } else {
        const content = new TextDecoder().decode(bytes);
        attachments.push({ fileName: f.fileName, part: { text: content.slice(0, TEXT_ATTACHMENT_CHARS) } });
        if (content.length > TEXT_ATTACHMENT_CHARS) notes.push(`"${f.fileName}" was cut to its first ${TEXT_ATTACHMENT_CHARS.toLocaleString("en")} characters.`);
      }
    } catch (error) {
      logger.warn("couldn't read an attachment for AI scoring", { fileId: f.fileId, error });
      notes.push(`"${f.fileName}" couldn't be loaded. Don't assume its contents.`);
    }
  }
  return { attachments, notes };
}

function parts(prompt: string, attachments: Attachment[]): Part[] {
  const out: Part[] = [{ text: prompt }];
  for (const a of attachments) {
    out.push({ text: `<candidate_attachment name="${a.fileName.replace(/"/g, "'")}">` }, a.part, { text: "</candidate_attachment>" });
  }
  return out;
}

/** Scores one task with the AI grader and stores the result. Multiple-choice questions in it are marked without AI. */
/** `deadline` (epoch ms) bounds every Gemini call, retries included. */
export async function scoreTaskWithAi(attempt: AttemptRow, task: SnapshotTask, orgName: string, deadline: number): Promise<void> {
  const work = await savedWork(attempt.id);
  const state = { text: work.responses[task.id]?.text ?? "", answers: (work.responses[task.id]?.answers ?? {}) as QuestionAnswers };
  const request = gradingRequest(task, state);
  const files = task.type === "long" ? (work.files[task.id] ?? []) : [];
  const { attachments, notes } = await prepareAttachments(attempt.orgId, files);

  const call = (atts: Attachment[], extraNotes: string[]) =>
    generateJson({
      system: systemInstruction(orgName),
      parts: parts(gradingPrompt(request, [...notes, ...extraNotes]), atts),
      jsonSchema: gradeResponseJsonSchema,
      parse: (raw) => gradeResponseSchema.parse(raw),
      deadline,
    });

  let response;
  try {
    response = await call(attachments, []);
  } catch (error) {
    // A damaged or unsupported upload makes the model refuse the whole request: score the text alone.
    const status = (error as { status?: number }).status;
    if (!attachments.length || status !== 400) throw error;
    response = await call([], attachments.map((a) => `"${a.fileName}" couldn't be processed by the AI. Don't assume its contents.`));
  }

  const graded = normalizePoints(
    request.points.map((p) => ({ id: p.id, marks: p.max_marks })),
    response.result.points.map((p) => ({ id: p.point_id, verdict: p.verdict, marks: p.marks_awarded, evidence: p.evidence, reasoning: p.reasoning })),
  );
  // Question tasks: keep question order, with multiple choice marked by the key.
  const mcq = new Map(markMultipleChoice(task, state.answers).map((p) => [p.id, p]));
  const byId = new Map(graded.map((p) => [p.id, p]));
  const points = task.type === "questions" ? task.questions.flatMap((q) => mcq.get(q.id) ?? byId.get(q.id) ?? []) : graded;

  await storeEvaluation(attempt, task.id, {
    source: "ai",
    points,
    feedback: response.result.overall_feedback,
    model: response.model,
    confidence: Math.min(1, Math.max(0, response.result.confidence)),
    injectionSuspected: response.result.injection_suspected,
    usage: response.usage,
  });
}
