import "server-only";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { emailLayout, type EmailBrand } from "@emlynk/email";
import { renderTemplate, type TemplateFormat, type TemplateValues } from "@emlynk/email/template";
import { getOrganization, getPublicOrg } from "@emlynk/platform/system";
import type { EmailJob } from "../../domain";
import { queueEmail } from "./index";

/** The organization's email look (name, logo, accent, footer), by id. Null when it's suspended. */
export async function orgEmailBrand(orgId: string): Promise<{ brand: EmailBrand; footer?: string; name: string } | null> {
  const org = await getPublicOrg((await getOrganization(orgId)).slug);
  if (!org) return null;
  return { name: org.name, brand: { name: org.name, logoOnDarkUrl: org.brand.logoOnDarkUrl, accent: org.brand.accent }, footer: org.brand.emailFooter };
}

export type TemplateRow = { id: string; name: string; subject: string; body: string; format: TemplateFormat };

export async function getTemplateRow(orgId: string, templateId: string): Promise<TemplateRow | null> {
  const row = unwrap(
    await createServiceClient().schema("notify").from("email_templates").select("id, name, subject, body, format").eq("organization_id", orgId).eq("id", templateId).maybeSingle(),
  );
  return row ? { ...row, format: row.format as TemplateFormat } : null;
}

/** A template imported from a starter kit, by its id in the kit. */
export async function templateIdByKitRef(orgId: string, kitRef: string): Promise<string | null> {
  const row = unwrap(await createServiceClient().schema("notify").from("email_templates").select("id").eq("organization_id", orgId).eq("kit_ref", kitRef).maybeSingle());
  return row?.id ?? null;
}

/**
 * Renders one recipient's email from a template, ready to queue: a text
 * template goes in the organization's layout; rich text keeps its own design.
 */
export async function renderTemplateEmail(orgId: string, template: TemplateRow, values: TemplateValues): Promise<{ subject: string; html: string; text: string } | null> {
  const org = await orgEmailBrand(orgId);
  if (!org) return null;
  const out = renderTemplate(template, { org_name: org.name, ...values });
  const html = template.format === "html" ? `<!doctype html><html><body>${out.html}</body></html>` : emailLayout(org.brand, { title: out.subject, bodyHtml: out.html, footer: org.footer });
  return { subject: out.subject, html, text: out.text };
}

/** Renders and queues a template email. Returns false when the template is gone or the organization is suspended. */
export async function queueTemplateEmail(input: {
  orgId: string;
  templateId: string;
  to: string;
  values: TemplateValues;
  replyTo?: string;
  attachments?: EmailJob["attachments"];
}): Promise<boolean> {
  const template = await getTemplateRow(input.orgId, input.templateId);
  if (!template) return false;
  const email = await renderTemplateEmail(input.orgId, template, input.values);
  if (!email) return false;
  await queueEmail({ orgId: input.orgId, to: input.to, replyTo: input.replyTo, attachments: input.attachments, ...email });
  return true;
}
