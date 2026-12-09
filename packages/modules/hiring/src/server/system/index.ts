import "server-only";
import { createServiceClient } from "@emlynk/db/service";
import { enqueue } from "@emlynk/jobs";
import { unwrap } from "@emlynk/auth/server";
import { chunk } from "../../domain";

export const BULK_MOVE_QUEUE = "hiring_bulk_move";
const CHUNK = 100;

export type BulkMove = { orgId: string; jobId: string; applicationIds: string[]; stepId: string; sendEmail: boolean; actorId: string };

/** Queues a large move in chunks; the caller has checked permission and that the job and step exist. */
export async function queueBulkMove(move: BulkMove): Promise<void> {
  const service = createServiceClient();
  for (const ids of chunk(move.applicationIds, CHUNK)) await enqueue(service, BULK_MOVE_QUEUE, { ...move, applicationIds: ids });
}

/** What another module needs to know about an application (interviews, the mailbox). */
export type ApplicationRef = { id: string; orgId: string; jobId: string; jobTitle: string; candidateId: string; stepId: string | null; status: string };

export async function getApplicationRef(orgId: string, applicationId: string): Promise<ApplicationRef | null> {
  const r = unwrap(
    await createServiceClient()
      .schema("hiring")
      .from("applications")
      .select("id, job_id, candidate_id, step_id, status, jobs(title)")
      .eq("organization_id", orgId)
      .eq("id", applicationId)
      .maybeSingle(),
  );
  if (!r) return null;
  const job = r.jobs as unknown as { title: string } | null;
  return { id: r.id, orgId, jobId: r.job_id, jobTitle: job?.title ?? "", candidateId: r.candidate_id, stepId: r.step_id, status: r.status };
}

/** A step's details, for other modules' entry actions. */
export async function getStepRef(orgId: string, stepId: string) {
  return unwrap(
    await createServiceClient()
      .schema("hiring")
      .from("job_steps")
      .select("id, job_id, name, kind, email_template_id, assessment_id, guide_md")
      .eq("organization_id", orgId)
      .eq("id", stepId)
      .maybeSingle(),
  );
}

/** Adds a line to an application's timeline from system code (another module's action). */
export async function recordApplicationEvent(input: { orgId: string; applicationId: string; type: "email" | "assessment" | "interview" | "note"; payload: Record<string, unknown>; actorId?: string | null }) {
  unwrap(
    await createServiceClient()
      .schema("hiring")
      .from("application_events")
      .insert({ organization_id: input.orgId, application_id: input.applicationId, type: input.type, payload: input.payload as never, actor_id: input.actorId ?? null }),
  );
}
