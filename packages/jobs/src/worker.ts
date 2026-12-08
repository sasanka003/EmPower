import "server-only";
import { logger } from "@emlynk/core";
import type { Db } from "@emlynk/db";
import type { DomainEvent, JobContext, Registry } from "@emlynk/module-kit";
import { DELIVERIES_QUEUE, EVENTS_QUEUE } from "./index";

type Message = { msg_id: number; read_ct: number; message: unknown };
type Handler = (payload: unknown, job: JobContext) => Promise<void>;
type QueuePlan = { queue: string; batchSize: number; maxAttempts: number; timeoutMs: number; resolve: (message: unknown) => Promise<Handler | null> };

/** How long one job may take unless its queue says otherwise. */
export const DEFAULT_JOB_TIMEOUT_MS = 10_000;

/** Seconds a claimed message stays hidden while it's being worked on. */
const VISIBILITY_SECONDS = 120;
const DEFAULT_MAX_ATTEMPTS = 5;

export type WorkerReport = { processed: number; failed: number; buried: number; queues: Record<string, number> };

/** 30s, 1m, 2m, 4m … capped at 1h. */
export function backoffSeconds(attempt: number): number {
  return Math.min(30 * 2 ** Math.max(attempt - 1, 0), 3600);
}

/**
 * One worker tick: drains every queue the registry knows about until they're
 * empty or the time budget runs out. Safe to run concurrently: pgmq hides a
 * claimed message from other readers until it's completed or times out.
 *
 *   1. platform_events     → fan out to one delivery per subscribing module
 *   2. platform_deliveries → run each subscriber's handler
 *   3. module queues       → run each queue's handler
 */
export async function runWorker({ registry, db, budgetMs = 50_000 }: { registry: Registry; db: Db; budgetMs?: number }): Promise<WorkerReport> {
  // Every job claimed must be able to finish by then.
  const deadline = Date.now() + budgetMs;
  const report: WorkerReport = { processed: 0, failed: 0, buried: 0, queues: {} };

  const plans: QueuePlan[] = [
    {
      queue: EVENTS_QUEUE,
      batchSize: 50,
      maxAttempts: DEFAULT_MAX_ATTEMPTS,
      timeoutMs: DEFAULT_JOB_TIMEOUT_MS,
      resolve: async () => async (message) => {
        const event = message as DomainEvent;
        for (const { module } of registry.subscribersOf(event.type)) {
          await call(db, "enqueue", { p_queue: DELIVERIES_QUEUE, p_message: { module, event }, p_delay_seconds: 0 });
        }
      },
    },
    {
      queue: DELIVERIES_QUEUE,
      batchSize: 20,
      maxAttempts: DEFAULT_MAX_ATTEMPTS,
      timeoutMs: DEFAULT_JOB_TIMEOUT_MS,
      resolve: async (message) => {
        const { module, event } = message as { module: string; event: DomainEvent };
        const sub = registry.subscribersOf(event.type).find((s) => s.module === module);
        if (!sub) return null; // subscription removed since: drop it
        const { default: handle } = await sub.subscription.handler();
        return (_payload, job) => handle(event, job);
      },
    },
    ...registry.jobs.map(
      (j): QueuePlan => ({
        queue: j.queue,
        batchSize: j.batchSize ?? 10,
        maxAttempts: j.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
        timeoutMs: j.timeoutMs ?? DEFAULT_JOB_TIMEOUT_MS,
        resolve: async () => (await j.handler()).default,
      }),
    ),
  ];

  let didWork = true;
  while (didWork && Date.now() < deadline) {
    didWork = false;
    for (const plan of plans) {
      // Claim only what can finish before the run ends; jobs run one after another.
      const room = Math.floor((deadline - Date.now()) / plan.timeoutMs);
      if (room < 1) continue;
      const messages = await call<Message[]>(db, "claim", { p_queue: plan.queue, p_quantity: Math.min(plan.batchSize, room), p_visibility_seconds: VISIBILITY_SECONDS });
      if (!messages.length) continue;
      didWork = true;
      for (const m of messages) {
        await runOne(db, plan, m, report, Math.min(deadline, Date.now() + plan.timeoutMs));
      }
      report.queues[plan.queue] = (report.queues[plan.queue] ?? 0) + messages.length;
    }
  }
  return report;
}

async function runOne(db: Db, plan: QueuePlan, m: Message, report: WorkerReport, jobDeadline: number) {
  const job: JobContext = { id: m.msg_id, attempt: m.read_ct, deadline: jobDeadline };
  try {
    const handler = await plan.resolve(m.message);
    if (handler) await handler(m.message, job);
    await call(db, "complete", { p_queue: plan.queue, p_msg_id: m.msg_id });
    report.processed++;
  } catch (error) {
    const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    if (m.read_ct >= plan.maxAttempts) {
      await call(db, "bury", { p_queue: plan.queue, p_msg_id: m.msg_id, p_attempts: m.read_ct, p_message: m.message, p_error: reason });
      report.buried++;
      logger.error("job buried", { queue: plan.queue, msgId: m.msg_id, attempts: m.read_ct, reason });
    } else {
      await call(db, "retry_later", { p_queue: plan.queue, p_msg_id: m.msg_id, p_delay_seconds: backoffSeconds(m.read_ct) });
      report.failed++;
      logger.warn("job failed; will retry", { queue: plan.queue, msgId: m.msg_id, attempt: m.read_ct, reason });
    }
  }
}

async function call<T = unknown>(db: Db, fn: "enqueue" | "claim" | "complete" | "bury" | "retry_later", args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.schema("jobs").rpc(fn as never, args as never);
  if (error) throw new Error(`jobs.${fn} failed: ${error.message}`);
  return (data ?? []) as T;
}
