import "server-only";
import { portalOrigin } from "@emlynk/core";
import { emailButton, emailLayout, paragraph } from "@emlynk/email";
import { senderEmail } from "@emlynk/email/transport";
import { getApplicationRef } from "@emlynk/hiring";
import { orgEmailBrand, queueEmail, queueTemplateEmail } from "@emlynk/notify/system";
import { getOrganization, getPublicOrg, issueAccessToken } from "@emlynk/platform/system";
import { candidateContact, fullName } from "@emlynk/talent";
import { buildIcs, formatSlot, PICK_DAYS, PICK_PURPOSE } from "../../domain";
import type { Interview } from "./rows";

async function context(interview: Interview) {
  const [org, candidate, app, brand] = await Promise.all([
    getOrganization(interview.orgId).then((o) => getPublicOrg(o.slug)),
    candidateContact(interview.orgId, interview.candidateId),
    getApplicationRef(interview.orgId, interview.applicationId),
    orgEmailBrand(interview.orgId),
  ]);
  if (!org || !candidate || !brand) return null;
  return { org, candidate, brand, jobTitle: app?.jobTitle ?? "the role" };
}

/**
 * Issues a new pick-a-time link (revoking the old one) and emails it: the
 * step's template with {{slot_link}} when there is one, otherwise a standard email.
 */
export async function sendPickLink(interview: Interview, opts: { emailTemplateId?: string | null; actorId?: string | null; again?: boolean }): Promise<void> {
  const c = await context(interview);
  if (!c) return;
  const token = await issueAccessToken({ orgId: interview.orgId, purpose: PICK_PURPOSE, subjectId: interview.id, ttlDays: PICK_DAYS, createdBy: opts.actorId ?? null });
  const link = `${portalOrigin(c.org.slug)}/interviews/${token}`;
  if (opts.emailTemplateId && !opts.again) {
    const sent = await queueTemplateEmail({
      orgId: interview.orgId,
      templateId: opts.emailTemplateId,
      to: c.candidate.email,
      values: { first_name: c.candidate.firstName, last_name: c.candidate.lastName, full_name: fullName(c.candidate), email: c.candidate.email, job_title: c.jobTitle, slot_link: link },
    });
    if (sent) return;
  }
  const lines = [
    `Hi ${c.candidate.firstName},`,
    opts.again
      ? `We need to find a new time for your interview for ${c.jobTitle}. Choose one that suits you.`
      : `${c.org.name} would like to interview you for ${c.jobTitle}. Choose a time that suits you.`,
    `The link is personal and works for ${PICK_DAYS} days.`,
  ];
  await queueEmail({
    orgId: interview.orgId,
    to: c.candidate.email,
    subject: `${c.org.name}: choose a time for your interview`,
    html: emailLayout(c.brand.brand, {
      title: "Choose your interview time",
      bodyHtml: `${lines.map(paragraph).join("")}<p style="margin:20px 0">${emailButton(c.brand.brand, link, "Choose a time")}</p>`,
      footer: c.brand.footer,
    }),
    text: `${lines.join("\n\n")}\n\nChoose a time: ${link}\n`,
  });
}

/** The confirmation with a calendar invitation (REQUEST), or the cancellation (CANCEL) of a time that was booked. */
export async function sendCalendarEmail(interview: Interview, method: "REQUEST" | "CANCEL"): Promise<void> {
  if (!interview.startsAt || !interview.endsAt) return;
  const c = await context(interview);
  if (!c) return;
  const when = formatSlot(interview.startsAt, interview.endsAt, c.org);
  const where = interview.mode === "online" ? interview.meetingUrl : interview.location;
  const lines =
    method === "REQUEST"
      ? [
          `Hi ${c.candidate.firstName},`,
          `Your interview for ${c.jobTitle} is booked for ${when} (${c.org.timeZone}).`,
          interview.mode === "online" ? `Join online: ${interview.meetingUrl}` : `Where: ${interview.location}`,
          ...(interview.instructions ? [interview.instructions] : []),
          "The attached invitation adds it to your calendar.",
        ]
      : [`Hi ${c.candidate.firstName},`, `Your interview for ${c.jobTitle} on ${when} is cancelled. ${c.org.name} will be in touch if anything changes.`];
  const ics = buildIcs({
    uid: `interview-${interview.id}@empower`,
    sequence: interview.icsSequence,
    method,
    start: new Date(interview.startsAt),
    end: new Date(interview.endsAt),
    summary: `Interview: ${c.jobTitle} (${c.org.name})`,
    description: lines.slice(1).join("\n"),
    location: where,
    url: interview.mode === "online" ? interview.meetingUrl : undefined,
    organizer: { name: c.org.name, email: senderEmail() },
    attendee: { name: fullName(c.candidate), email: c.candidate.email },
  });
  await queueEmail({
    orgId: interview.orgId,
    to: c.candidate.email,
    subject: method === "REQUEST" ? `${c.org.name}: your interview on ${when}` : `${c.org.name}: interview cancelled`,
    html: emailLayout(c.brand.brand, {
      title: method === "REQUEST" ? "Your interview is booked" : "Your interview is cancelled",
      bodyHtml: lines.map((l) => paragraph(l)).join("") + (interview.mode === "online" && method === "REQUEST" ? `<p style="margin:20px 0">${emailButton(c.brand.brand, interview.meetingUrl, "Join the interview")}</p>` : ""),
      footer: c.brand.footer,
    }),
    text: `${lines.join("\n\n")}\n`,
    attachments: [{ filename: "interview.ics", content: ics, contentType: `text/calendar; charset=utf-8; method=${method}` }],
  });
}
