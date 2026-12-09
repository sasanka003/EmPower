import "server-only";
import { z } from "zod";
import type { DomainEvent } from "@emlynk/module-kit";
import { startInterview } from "../system";

const payload = z.object({
  applicationId: z.uuid(),
  jobId: z.uuid(),
  candidateId: z.uuid(),
  stepId: z.uuid(),
  kind: z.string(),
  emailTemplateId: z.uuid().nullish(),
  sendEmail: z.boolean(),
  actorId: z.uuid().nullish(),
});

/** hiring.application_moved: a candidate entering an interview step gets an interview and a link to choose its time. */
export default async function handle(event: DomainEvent): Promise<void> {
  const p = payload.parse(event.payload);
  if (p.kind !== "interview") return;
  await startInterview({
    orgId: event.orgId,
    applicationId: p.applicationId,
    candidateId: p.candidateId,
    jobId: p.jobId,
    stepId: p.stepId,
    emailTemplateId: p.emailTemplateId ?? null,
    sendEmail: p.sendEmail,
    actorId: p.actorId ?? null,
  });
}
