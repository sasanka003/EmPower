import "server-only";
import { z } from "zod";
import type { DomainEvent } from "@emlynk/module-kit";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { queueTemplateEmail } from "@emlynk/notify/system";
import { getOrganization, getPublicOrg } from "@emlynk/platform/system";
import { candidateContact, fullName, portalLinkFor } from "@emlynk/talent";

export const movedPayload = z.object({
  moveId: z.uuid(),
  applicationId: z.uuid(),
  jobId: z.uuid(),
  candidateId: z.uuid(),
  stepId: z.uuid(),
  kind: z.string(),
  assessmentId: z.uuid().nullable().optional(),
  sendEmail: z.boolean(),
  actorId: z.uuid().nullable().optional(),
});

/** Step kinds whose email another module sends, with its own link, when that module is on. */
const SENT_BY: Record<string, string> = { assessment: "assessments", interview: "interviews" };

/**
 * hiring.application_moved: sends the step's email template to the candidate
 * and notes it on the timeline. Assessment and interview steps are emailed by
 * those modules (the email carries their link) when they're switched on.
 */
export default async function handle(event: DomainEvent): Promise<void> {
  const p = movedPayload.parse(event.payload);
  if (!p.sendEmail) return;
  const db = createServiceClient().schema("hiring");
  const step = unwrap(await db.from("job_steps").select("name, email_template_id, jobs(title)").eq("organization_id", event.orgId).eq("id", p.stepId).maybeSingle());
  if (!step?.email_template_id) return;

  const org = await getPublicOrg((await getOrganization(event.orgId)).slug);
  if (!org) return;
  const owner = SENT_BY[p.kind];
  if (owner && org.modules.includes(owner)) return;

  // At least once: one email per move.
  const sent = unwrap(
    await db.from("application_events").select("id").eq("organization_id", event.orgId).eq("application_id", p.applicationId).eq("type", "email").eq("payload->>moveId", p.moveId).limit(1),
  );
  if (sent.length) return;

  const candidate = await candidateContact(event.orgId, p.candidateId);
  if (!candidate) return;
  const portal = org.modules.includes("talent") ? await portalLinkFor({ orgId: event.orgId, candidateId: p.candidateId, createdBy: p.actorId ?? null }) : null;
  const queued = await queueTemplateEmail({
    orgId: event.orgId,
    templateId: step.email_template_id,
    to: candidate.email,
    values: {
      first_name: candidate.firstName,
      last_name: candidate.lastName,
      full_name: fullName(candidate),
      email: candidate.email,
      job_title: (step.jobs as unknown as { title: string } | null)?.title ?? "",
      step_name: step.name,
      ...(portal ? { portal_link: portal } : {}),
    },
  });
  if (!queued) return;
  unwrap(
    await db
      .from("application_events")
      .insert({ organization_id: event.orgId, application_id: p.applicationId, type: "email", payload: { moveId: p.moveId, templateId: step.email_template_id, step: step.name } }),
  );
}
