import "server-only";
import { z } from "zod";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";

const payload = z.object({ orgId: z.uuid(), jobId: z.uuid(), applicationIds: z.array(z.uuid()).max(500), stepId: z.uuid(), sendEmail: z.boolean(), actorId: z.uuid() });

/** hiring_bulk_move: one chunk of a large move. Moving again is harmless: applications already in the step are skipped. */
export default async function handle(message: unknown): Promise<void> {
  const m = payload.parse(message);
  const db = createServiceClient().schema("hiring");
  const job = unwrap(await db.from("jobs").select("id").eq("organization_id", m.orgId).eq("id", m.jobId).maybeSingle());
  if (!job) return;
  unwrap(await db.rpc("move_applications", { p_job_id: m.jobId, p_application_ids: m.applicationIds, p_step_id: m.stepId, p_send_email: m.sendEmail, p_actor: m.actorId }));
}
