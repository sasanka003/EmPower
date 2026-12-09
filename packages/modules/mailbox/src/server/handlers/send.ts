import "server-only";
import { z } from "zod";
import type { JobContext } from "@emlynk/module-kit";
import { sendOutgoing } from "../system";

const payload = z.object({ outboxId: z.uuid() });
export const SEND_ATTEMPTS = 5;

/** mailbox_send: one reply, within the account's rate. Already sent: nothing happens. */
export default async function handle(message: unknown, job: JobContext): Promise<void> {
  await sendOutgoing(payload.parse(message).outboxId, job.attempt, SEND_ATTEMPTS);
}
