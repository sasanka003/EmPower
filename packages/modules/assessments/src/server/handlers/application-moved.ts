import "server-only";
import { z } from "zod";
import type { DomainEvent } from "@emlynk/module-kit";
import { portalOrigin } from "@emlynk/core";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { queueTemplateEmail } from "@emlynk/notify/system";
import { getOrganization } from "@emlynk/platform/system";
import { candidateContact, fullName, portalLinkFor, sendPortalInvite } from "@emlynk/talent";

/** The part of hiring.application_moved this module reads. */
const payload = z.object({
  applicationId: z.uuid(),
  candidateId: z.uuid(),
  kind: z.string(),
  assessmentId: z.uuid().nullish(),
  emailTemplateId: z.uuid().nullish(),
  sendEmail: z.boolean(),
  actorId: z.uuid().nullish(),
});

/**
 * hiring.application_moved: a candidate entering an assessment step is
 * invited to the step's assessment and emailed (the step's template, with
 * {{assessment_link}}, or the standard portal invitation). Already invited:
 * nothing happens. Publishes assessments.candidate_invited for hiring's timeline.
 */
export default async function handle(event: DomainEvent): Promise<void> {
  const p = payload.parse(event.payload);
  if (p.kind !== "assessment" || !p.assessmentId) return;
  const service = createServiceClient();
  const assessment = unwrap(
    await service.schema("assessments").from("assessments").select("id, title, status").eq("organization_id", event.orgId).eq("id", p.assessmentId).maybeSingle(),
  );
  if (!assessment) return;
  if (assessment.status !== "live") {
    await publish(event.orgId, { applicationId: p.applicationId, assessmentId: assessment.id, text: `Not invited to “${assessment.title}”: it isn't open to candidates.` });
    return;
  }

  const inserted = unwrap(
    await service
      .schema("assessments")
      .from("invites")
      .upsert({ organization_id: event.orgId, assessment_id: assessment.id, candidate_id: p.candidateId, invited_by: p.actorId ?? null }, { onConflict: "assessment_id,candidate_id", ignoreDuplicates: true })
      .select("id"),
  );
  if (!inserted.length) return; // invited before (or a redelivery)

  if (p.sendEmail) {
    const candidate = await candidateContact(event.orgId, p.candidateId);
    if (candidate && p.emailTemplateId) {
      const org = await getOrganization(event.orgId);
      await queueTemplateEmail({
        orgId: event.orgId,
        templateId: p.emailTemplateId,
        to: candidate.email,
        values: {
          first_name: candidate.firstName,
          last_name: candidate.lastName,
          full_name: fullName(candidate),
          email: candidate.email,
          assessment_link: `${portalOrigin(org.slug)}/assessments/${assessment.id}`,
          portal_link: (await portalLinkFor({ orgId: event.orgId, candidateId: p.candidateId, createdBy: p.actorId ?? null })) ?? undefined,
        },
      });
    } else if (candidate) {
      await sendPortalInvite({ orgId: event.orgId, candidateId: p.candidateId, invitedBy: p.actorId ?? null, intro: `You're invited to take the "${assessment.title}" assessment.` });
    }
  }
  await publish(event.orgId, { applicationId: p.applicationId, assessmentId: assessment.id, text: `Invited to “${assessment.title}”` });
}

async function publish(orgId: string, payload: { applicationId: string; assessmentId: string; text: string }) {
  unwrap(await createServiceClient().schema("jobs").rpc("publish_event", { p_type: "assessments.candidate_invited", p_org: orgId, p_payload: payload }));
}
