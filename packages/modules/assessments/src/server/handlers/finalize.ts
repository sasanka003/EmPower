import "server-only";
import { z } from "zod";
import { logger } from "@emlynk/core";
import { getAttempt, submit } from "../system/attempts";

const payload = z.object({ attemptId: z.uuid() });

/**
 * assessments_finalize: queued by start_attempt() to become visible at the
 * deadline plus the grace period. Submits whatever was saved if the candidate
 * hasn't. Idempotent: a submitted attempt is left alone.
 */
export default async function handle(message: unknown): Promise<void> {
  const { attemptId } = payload.parse(message);
  const attempt = await getAttempt(attemptId);
  if (!attempt || attempt.status !== "in_progress") return;
  if (Date.now() < Date.parse(attempt.deadlineAt)) {
    // Only if the clock moved under us: the message was delayed to the deadline. Retry later.
    throw new Error("finalize ran before the deadline");
  }
  if (await submit(attempt.id, true)) {
    logger.info("attempt finalized", { attemptId, lateBySeconds: Math.round((Date.now() - Date.parse(attempt.deadlineAt)) / 1000) });
  }
}
