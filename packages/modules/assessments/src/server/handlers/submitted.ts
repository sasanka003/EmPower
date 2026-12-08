import "server-only";
import { z } from "zod";
import { isAiConfigured } from "@emlynk/ai";
import { needsAi } from "../../domain";
import { db, getAttempt, versionSnapshot } from "../system/attempts";
import { sendReceipt } from "../system/emails";
import { anyAiScore, autoMark, requestAiScores } from "../system/scoring";

const payload = z.object({ attemptId: z.uuid() });

/**
 * assessments_submitted: queued by submit_attempt(). Marks multiple choice,
 * asks for AI scores (one job per task) when the assessment uses AI, and
 * emails the candidate a receipt. Delivery is at least once: marking and the
 * AI request are idempotent; a redelivery may send a second receipt.
 */
export default async function handle(message: unknown): Promise<void> {
  const { attemptId } = payload.parse(message);
  const attempt = await getAttempt(attemptId);
  if (!attempt || attempt.status === "in_progress" || !attempt.submittedAt) return;
  const snapshot = await versionSnapshot(attempt.versionId);

  await autoMark(attempt, snapshot);

  const settings = await db().from("assessments").select("ai_enabled").eq("id", attempt.assessmentId).single();
  const aiTasks = snapshot.tasks.filter(needsAi).map((t) => t.id);
  const alreadyAsked = attempt.reviewStatus !== "pending_review" || attempt.aiPending.length > 0 || (await anyAiScore(attempt.id));
  if (settings.data?.ai_enabled && isAiConfigured() && aiTasks.length && !alreadyAsked) {
    await requestAiScores(attempt.id, aiTasks);
  }

  await sendReceipt({ ...attempt, submittedAt: attempt.submittedAt }, snapshot.title, attempt.status === "auto_submitted");
}
