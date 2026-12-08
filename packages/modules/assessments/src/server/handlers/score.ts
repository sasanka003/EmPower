import "server-only";
import { z } from "zod";
import { isPermanentAiError } from "@emlynk/ai";
import type { JobContext } from "@emlynk/module-kit";
import { logger } from "@emlynk/core";
import { findTask } from "../../domain";
import { getAttempt, versionSnapshot } from "../system/attempts";
import { publicOrgById } from "../system/emails";
import { finishAiTask, hasAiScoreSince, scoreTaskWithAi } from "../system/scoring";

const payload = z.object({ attemptId: z.uuid(), taskId: z.uuid(), requestedAt: z.string() });

/** Must match the queue's maxAttempts in the manifest. */
export const SCORE_MAX_ATTEMPTS = 4;

/**
 * assessments_score: one task's AI score. Transient failures (rate limits,
 * timeouts) retry with backoff; a permanent one, or the last try, gives up
 * and hands the task to reviewers instead of leaving it "scoring" forever.
 */
export default async function handle(message: unknown, job: JobContext): Promise<void> {
  const { attemptId, taskId, requestedAt } = payload.parse(message);
  const attempt = await getAttempt(attemptId);
  if (!attempt) return;
  const task = findTask(await versionSnapshot(attempt.versionId), taskId);
  // Already reviewed (a reviewer didn't wait), or already scored by an earlier delivery: nothing to do.
  if (!task || attempt.reviewStatus === "reviewed" || (await hasAiScoreSince(attemptId, taskId, requestedAt))) {
    await finishAiTask(attemptId, taskId, false);
    return;
  }
  try {
    const org = await publicOrgById(attempt.orgId);
    await scoreTaskWithAi(attempt, task, org?.name ?? "the hiring team", job.deadline);
    await finishAiTask(attemptId, taskId, false);
  } catch (error) {
    if (!isPermanentAiError(error) && job.attempt < SCORE_MAX_ATTEMPTS) throw error;
    logger.error("AI scoring gave up", { attemptId, taskId, attempt: job.attempt, error: error instanceof Error ? error.message : String(error) });
    await finishAiTask(attemptId, taskId, true);
  }
}
