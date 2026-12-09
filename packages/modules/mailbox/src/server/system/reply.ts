import "server-only";
import { getTemplateRow, renderTemplateEmail } from "@emlynk/notify/system";
import { replySubject, senderName } from "../../domain";

/** A template filled in for the sender of an email, as a reply to it. */
export async function renderReply(orgId: string, templateId: string, m: { from_email: string; from_name: string; subject: string }) {
  const template = await getTemplateRow(orgId, templateId);
  if (!template) return null;
  const name = senderName(m.from_name, m.from_email);
  const email = await renderTemplateEmail(orgId, template, {
    first_name: name.firstName,
    last_name: name.lastName,
    full_name: `${name.firstName} ${name.lastName}`.trim(),
    email: m.from_email,
    subject: m.subject,
  });
  return email ? { ...email, subject: email.subject || replySubject(m.subject) } : null;
}
