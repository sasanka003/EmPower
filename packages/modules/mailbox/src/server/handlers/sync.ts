import "server-only";
import { z } from "zod";
import type { JobContext } from "@emlynk/module-kit";
import { syncAccount } from "../system";

const payload = z.object({ accountId: z.uuid() });

/** mailbox_sync: queued every five minutes by pg_cron (private.queue_mailbox_syncs), or by "Sync now". */
export default async function handle(message: unknown, job: JobContext): Promise<void> {
  await syncAccount(payload.parse(message).accountId, job.deadline);
}
