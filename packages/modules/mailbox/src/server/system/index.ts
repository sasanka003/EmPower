import "server-only";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { sanitizeEmailHtml } from "@emlynk/email/template";
import { enqueue } from "@emlynk/jobs";
import { sendDelaySeconds, snippetOf, type ProviderKey } from "../../domain";
import { providerFor } from "./providers";

export const SYNC_QUEUE = "mailbox_sync";
export const SEND_QUEUE = "mailbox_send";
const db = () => createServiceClient().schema("mailbox");

type Account = { id: string; organization_id: string; provider: ProviderKey; address: string; enabled: boolean; synced_until: string | null; send_per_minute: number };
const ACCOUNT = "id, organization_id, provider, address, enabled, synced_until, send_per_minute";

async function account(id: string): Promise<Account | null> {
  const r = unwrap(await db().from("accounts").select(ACCOUNT).eq("id", id).maybeSingle());
  return r ? { ...r, provider: r.provider as ProviderKey } : null;
}

/**
 * Fetches new messages for one mailbox and stores them (bodies sanitized).
 * Stops early near `deadline`; the next run carries on from `synced_until`.
 * Messages already stored are skipped, so a redelivery is harmless.
 */
export async function syncAccount(accountId: string, deadline: number): Promise<{ added: number }> {
  const a = await account(accountId);
  if (!a?.enabled) return { added: 0 };
  const provider = providerFor(a.provider);
  try {
    const listed = await provider.listSince(a.address, a.synced_until ? new Date(a.synced_until) : null, 100);
    const known = new Set(
      listed.length
        ? unwrap(await db().from("messages").select("provider_id").eq("account_id", a.id).in("provider_id", listed.map((m) => m.providerId))).map((r) => r.provider_id)
        : [],
    );
    let added = 0;
    let until = a.synced_until;
    for (const m of listed) {
      if (Date.now() > deadline - 3_000) break;
      if (!known.has(m.providerId)) {
        const full = await provider.get(m);
        const { error } = await db()
          .from("messages")
          .insert({
            organization_id: a.organization_id,
            account_id: a.id,
            provider_id: m.providerId,
            provider_ref: m.providerRef,
            from_email: m.fromEmail.slice(0, 254),
            from_name: m.fromName.slice(0, 300),
            subject: m.subject.slice(0, 1000),
            snippet: snippetOf(m.snippet || full.text, 500),
            body_text: full.text.slice(0, 200_000),
            body_html: full.html ? sanitizeEmailHtml(full.html).slice(0, 500_000) : null,
            attachments: full.attachments.slice(0, 50),
            received_at: m.receivedAt.toISOString(),
          });
        if (error && error.code !== "23505") throw error;
        if (!error) added++;
      }
      until = m.receivedAt.toISOString();
    }
    unwrap(await db().from("accounts").update({ last_synced_at: new Date().toISOString(), synced_until: until, sync_error: null }).eq("id", a.id));
    return { added };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "Sync failed.";
    unwrap(await db().from("accounts").update({ last_synced_at: new Date().toISOString(), sync_error: message }).eq("id", a.id));
    throw error;
  }
}

export async function queueSync(accountId: string, orgId: string): Promise<void> {
  await enqueue(createServiceClient(), SYNC_QUEUE, { accountId, orgId });
}

/**
 * Puts a reply (or any email from the mailbox) on the send queue, held back
 * so the account sends at most `send_per_minute`. The caller has authorized it.
 */
export async function queueOutgoing(input: { orgId: string; accountId: string; messageId: string | null; to: string; subject: string; html: string; text: string; createdBy: string | null }): Promise<void> {
  const a = await account(input.accountId);
  if (!a || a.organization_id !== input.orgId) throw new Error("Mailbox not found.");
  const { count } = await db().from("outbox").select("id", { count: "exact", head: true }).eq("account_id", a.id).eq("status", "queued");
  const row = unwrap(
    await db()
      .from("outbox")
      .insert({
        organization_id: input.orgId,
        account_id: a.id,
        message_id: input.messageId,
        to_email: input.to,
        subject: input.subject,
        html: input.html,
        body_text: input.text,
        created_by: input.createdBy,
      })
      .select("id")
      .single(),
  );
  await enqueue(createServiceClient(), SEND_QUEUE, { outboxId: row.id }, sendDelaySeconds(count ?? 0, a.send_per_minute));
}

/** Sends one queued email. Over the account's rate, it's put back for a minute. Returns false when it was put back. */
export async function sendOutgoing(outboxId: string, attempt: number, maxAttempts: number): Promise<boolean> {
  const row = unwrap(await db().from("outbox").select("id, account_id, to_email, subject, html, body_text, status, message_id").eq("id", outboxId).maybeSingle());
  if (!row || row.status !== "queued") return true;
  const a = await account(row.account_id);
  if (!a) return true;
  const { count } = await db()
    .from("outbox")
    .select("id", { count: "exact", head: true })
    .eq("account_id", a.id)
    .gt("sent_at", new Date(Date.now() - 60_000).toISOString());
  if ((count ?? 0) >= a.send_per_minute) {
    await enqueue(createServiceClient(), SEND_QUEUE, { outboxId }, 60);
    return false;
  }
  try {
    await providerFor(a.provider).send({ from: a.address, to: row.to_email, subject: row.subject, html: row.html, text: row.body_text });
  } catch (error) {
    const last = attempt >= maxAttempts;
    unwrap(
      await db()
        .from("outbox")
        .update({ attempts: attempt, error: error instanceof Error ? error.message.slice(0, 500) : "Send failed.", ...(last ? { status: "failed" } : {}) })
        .eq("id", row.id),
    );
    throw error;
  }
  unwrap(await db().from("outbox").update({ status: "sent", sent_at: new Date().toISOString(), attempts: attempt, error: null }).eq("id", row.id));
  if (row.message_id) unwrap(await db().from("messages").update({ status: "replied" }).eq("id", row.message_id).in("status", ["new"]));
  return true;
}
