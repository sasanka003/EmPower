import "server-only";
import { portalOrigin } from "@emlynk/core";
import { emailButton, emailLayout, paragraph } from "@emlynk/email";
import { queueEmail } from "@emlynk/notify/system";
import { getOrganization, getPublicOrg, type PublicOrg } from "@emlynk/platform/system";
import { candidateContact, emailBrand } from "@emlynk/talent";
import { formatInZone } from "../../domain";
import type { AttemptRow } from "./attempts";

/** The organization as a public page sees it (name, brand, time zone), by id. */
export async function publicOrgById(orgId: string): Promise<PublicOrg | null> {
  const org = await getOrganization(orgId);
  return getPublicOrg(org.slug);
}

/** Tells the candidate their work arrived, and whether it was sent by them or when time ran out. */
export async function sendReceipt(attempt: AttemptRow & { submittedAt: string }, title: string, auto: boolean): Promise<void> {
  const [org, candidate] = await Promise.all([publicOrgById(attempt.orgId), candidateContact(attempt.orgId, attempt.candidateId)]);
  if (!org || !candidate) return;
  const brand = emailBrand(org);
  const href = `${portalOrigin(org.slug)}/assessments/${attempt.assessmentId}`;
  const lines = [
    `Hi ${candidate.firstName},`,
    auto
      ? `Time ran out on "${title}", so we submitted the work you had saved, at ${formatInZone(attempt.submittedAt, org)}.`
      : `We received your answers to "${title}" at ${formatInZone(attempt.submittedAt, org)}.`,
    `${org.name} will be in touch about the next steps. There's nothing more you need to do.`,
  ];
  await queueEmail({
    orgId: attempt.orgId,
    to: candidate.email,
    subject: `${org.name}: we received your assessment`,
    html: emailLayout(brand, {
      title: "We received your assessment",
      bodyHtml: `${lines.map(paragraph).join("")}<p style="margin:20px 0">${emailButton(brand, href, "View in the portal")}</p>`,
      footer: org.brand.emailFooter,
    }),
    text: `${lines.join("\n\n")}\n\nView in the portal: ${href}\n`,
  });
}
