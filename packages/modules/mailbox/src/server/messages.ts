import "server-only";
import type { z } from "zod";
import { AppError, decodeCursor, isAppError, mutation, orgTag, toPage, type Mutation, type Page } from "@emlynk/core";
import { requirePermission, type AuthContext } from "@emlynk/auth";
import { audit, unwrap } from "@emlynk/auth/server";
import { escapeHtml } from "@emlynk/email";
import { addApplication } from "@emlynk/hiring";
import { senderName, replySubject, type archiveInput, type MessageStatus, type rejectInput, type replyInput, type shortlistInput } from "../domain";
import { renderReply } from "./system/reply";
import { queueOutgoing } from "./system";

export const inboxTag = (orgId: string) => orgTag(orgId, "mailbox", "inbox");

export type MessageSummary = { id: string; fromEmail: string; fromName: string; subject: string; snippet: string; receivedAt: string; status: MessageStatus; jobId: string | null };
export type Message = MessageSummary & { accountId: string; bodyText: string; bodyHtml: string | null; attachments: { name: string; size: number }[]; applicationId: string | null };

const SUMMARY = "id, from_email, from_name, subject, snippet, received_at, status, job_id";
type SummaryRow = { id: string; from_email: string; from_name: string; subject: string; snippet: string; received_at: string; status: string; job_id: string | null };
const toSummary = (r: SummaryRow): MessageSummary => ({
  id: r.id,
  fromEmail: r.from_email,
  fromName: r.from_name,
  subject: r.subject,
  snippet: r.snippet,
  receivedAt: r.received_at,
  status: r.status as MessageStatus,
  jobId: r.job_id,
});

/** The inbox, newest first, optionally one status. */
export async function listMessages(ctx: AuthContext, input: { status?: MessageStatus; cursor?: string; limit: number }): Promise<Page<MessageSummary>> {
  let query = ctx.db
    .schema("mailbox")
    .from("messages")
    .select(SUMMARY)
    .eq("organization_id", ctx.org.id)
    .order("received_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(input.limit + 1);
  if (input.status) query = query.eq("status", input.status);
  const after = decodeCursor(input.cursor);
  if (after) query = query.or(`received_at.lt.${after.sort},and(received_at.eq.${after.sort},id.lt.${after.id})`);
  return toPage(unwrap(await query).map(toSummary), input.limit, (m) => ({ sort: m.receivedAt, id: m.id }));
}

export async function getMessage(ctx: AuthContext, id: string): Promise<Message | null> {
  const r = unwrap(
    await ctx.db
      .schema("mailbox")
      .from("messages")
      .select(`${SUMMARY}, account_id, body_text, body_html, attachments, application_id`)
      .eq("organization_id", ctx.org.id)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!r) return null;
  return {
    ...toSummary(r),
    accountId: r.account_id,
    bodyText: r.body_text,
    bodyHtml: r.body_html,
    attachments: r.attachments as Message["attachments"],
    applicationId: r.application_id,
  };
}

async function messagesById(ctx: AuthContext, ids: readonly string[]) {
  return unwrap(await ctx.db.schema("mailbox").from("messages").select("id, account_id, from_email, from_name, subject, status").eq("organization_id", ctx.org.id).in("id", [...ids]));
}

/** Adds each sender to a job (new people become candidates) and marks the emails shortlisted. */
export async function shortlist(ctx: AuthContext, input: z.output<typeof shortlistInput>): Promise<Mutation<{ added: number; already: number }>> {
  requirePermission(ctx, "mailbox.messages.screen");
  let added = 0;
  let already = 0;
  for (const m of await messagesById(ctx, input.messageIds)) {
    const name = senderName(m.from_name, m.from_email);
    let applicationId: string | null = null;
    try {
      const r = await addApplication(ctx, { jobId: input.jobId, ...name, email: m.from_email, sendEmail: input.sendEmail, source: "mailbox", sourceRef: { messageId: m.id } });
      applicationId = r.data.id;
      added++;
    } catch (error) {
      if (!(isAppError(error) && error.code === "conflict")) throw error;
      already++;
    }
    unwrap(
      await ctx.db
        .schema("mailbox")
        .from("messages")
        .update({ status: "shortlisted", job_id: input.jobId, ...(applicationId ? { application_id: applicationId } : {}), screened_by: ctx.user.id, screened_at: new Date().toISOString() })
        .eq("id", m.id),
    );
  }
  await audit(ctx, { action: "mailbox.shortlisted", entity: "job", entityId: input.jobId, data: { added, already } });
  return mutation({ added, already }, [inboxTag(ctx.org.id), orgTag(ctx.org.id, "hiring", "job", input.jobId)]);
}

/** Marks emails rejected and, with a template, queues the answer to each sender. */
export async function reject(ctx: AuthContext, input: z.output<typeof rejectInput>): Promise<Mutation<{ rejected: number }>> {
  requirePermission(ctx, "mailbox.messages.screen");
  const rows = await messagesById(ctx, input.messageIds);
  for (const m of rows) {
    if (input.templateId) {
      const email = await renderReply(ctx.org.id, input.templateId, m);
      if (email) await queueOutgoing({ orgId: ctx.org.id, accountId: m.account_id, messageId: m.id, to: m.from_email, ...email, createdBy: ctx.user.id });
    }
  }
  if (rows.length) {
    unwrap(
      await ctx.db
        .schema("mailbox")
        .from("messages")
        .update({ status: "rejected", screened_by: ctx.user.id, screened_at: new Date().toISOString() })
        .eq("organization_id", ctx.org.id)
        .in("id", rows.map((m) => m.id)),
    );
  }
  await audit(ctx, { action: "mailbox.rejected", entity: "mailbox", entityId: ctx.org.id, data: { count: rows.length, templateId: input.templateId } });
  return mutation({ rejected: rows.length }, [inboxTag(ctx.org.id)]);
}

export async function archive(ctx: AuthContext, input: z.output<typeof archiveInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "mailbox.messages.screen");
  unwrap(await ctx.db.schema("mailbox").from("messages").update({ status: "archived", screened_by: ctx.user.id, screened_at: new Date().toISOString() }).eq("organization_id", ctx.org.id).in("id", input.messageIds));
  return mutation(null, [inboxTag(ctx.org.id)]);
}

/** Queues a reply: a template filled in for the sender, or the text written here. */
export async function reply(ctx: AuthContext, input: z.output<typeof replyInput>): Promise<Mutation<null>> {
  requirePermission(ctx, "mailbox.messages.screen");
  const [m] = await messagesById(ctx, [input.messageId]);
  if (!m) throw AppError.notFound();
  let email: { subject: string; html: string; text: string } | null;
  if (input.templateId) {
    email = await renderReply(ctx.org.id, input.templateId, m);
    if (!email) throw AppError.invalid("That template no longer exists. Choose another.");
  } else {
    const text = input.body;
    email = { subject: input.subject || replySubject(m.subject), text, html: text.split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("") };
  }
  await queueOutgoing({ orgId: ctx.org.id, accountId: m.account_id, messageId: m.id, to: m.from_email, ...email, createdBy: ctx.user.id });
  await audit(ctx, { action: "mailbox.replied", entity: "mailbox_message", entityId: m.id, data: { templateId: input.templateId } });
  return mutation(null, [inboxTag(ctx.org.id)]);
}
