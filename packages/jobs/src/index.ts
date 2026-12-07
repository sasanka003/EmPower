import type { Db } from "@emlynk/db";
import { AppError } from "@emlynk/core";

export const EVENTS_QUEUE = "platform_events";
export const DELIVERIES_QUEUE = "platform_deliveries";

/**
 * Publishes a domain event. With a user-scoped client the database checks the
 * caller belongs to `orgId`; subscribers run later in the worker, at least once.
 * For events that must commit atomically with a write, publish from the SQL
 * function doing the write instead (private.publish_event).
 */
export async function publishEvent(db: Db, event: { type: string; orgId: string; payload?: Record<string, unknown> }): Promise<void> {
  const { error } = await db.schema("jobs").rpc("publish_event", {
    p_type: event.type,
    p_org: event.orgId,
    p_payload: (event.payload ?? {}) as never,
  });
  if (error) throw AppError.internal("Couldn't publish event", error);
}

/** Puts work on a module's queue. Service-role client only (system code). */
export async function enqueue(service: Db, queue: string, payload: Record<string, unknown>, delaySeconds = 0): Promise<number> {
  const { data, error } = await service.schema("jobs").rpc("enqueue", {
    p_queue: queue,
    p_message: payload as never,
    p_delay_seconds: delaySeconds,
  });
  if (error) throw AppError.internal(`Couldn't enqueue on ${queue}`, error);
  return data;
}
