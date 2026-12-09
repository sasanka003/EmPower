import "server-only";
import { z } from "zod";
import { htmlToText } from "@emlynk/email/template";
import type { FullMessage, MailProvider, OutgoingMail, ProviderMessage } from "./types";

/**
 * Production: Zoho Mail's REST API with an OAuth refresh token (scopes
 * ZohoMail.messages.ALL). `region` is the data centre's domain suffix
 * ("com", "eu", "in", "com.au").
 *
 * Written against Zoho's API documentation; it has not run against a live
 * account yet (see docs/PHASES.md).
 */

export type ZohoConfig = { clientId: string; clientSecret: string; refreshToken: string; accountId: string; region: string };

const tokenSchema = z.object({ access_token: z.string(), expires_in: z.number().optional() });
const listSchema = z.object({
  data: z.array(
    z.object({
      messageId: z.string(),
      folderId: z.string(),
      fromAddress: z.string(),
      sender: z.string().default(""),
      subject: z.string().default(""),
      summary: z.string().default(""),
      receivedTime: z.union([z.string(), z.number()]),
      toAddress: z.string().default(""),
    }),
  ),
});
const contentSchema = z.object({ data: z.object({ content: z.string().default("") }) });

let cachedToken: { value: string; expires: number; key: string } | null = null;

export function zohoProvider(config: ZohoConfig): MailProvider {
  const accounts = `https://accounts.zoho.${config.region}`;
  const mail = `https://mail.zoho.${config.region}/api/accounts/${encodeURIComponent(config.accountId)}`;

  async function token(): Promise<string> {
    if (cachedToken && cachedToken.key === config.accountId && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
    const params = new URLSearchParams({ refresh_token: config.refreshToken, client_id: config.clientId, client_secret: config.clientSecret, grant_type: "refresh_token" });
    const res = await fetch(`${accounts}/oauth/v2/token?${params}`, { method: "POST", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Zoho sign-in failed (${res.status}). Check the mailbox's refresh token.`);
    const t = tokenSchema.parse(await res.json());
    cachedToken = { value: t.access_token, expires: Date.now() + (t.expires_in ?? 3600) * 1000, key: config.accountId };
    return t.access_token;
  }

  async function api(path: string, init?: RequestInit): Promise<unknown> {
    const res = await fetch(`${mail}${path}`, {
      ...init,
      headers: { Authorization: `Zoho-oauthtoken ${await token()}`, "Content-Type": "application/json", ...init?.headers },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 429) throw new Error("Zoho is rate limiting this mailbox. It will be retried.");
    if (!res.ok) throw new Error(`Zoho answered ${res.status}`);
    return res.json();
  }

  return {
    async listSince(address: string, since: Date | null, limit: number): Promise<ProviderMessage[]> {
      // Newest first; stop at the first one already seen.
      const body = listSchema.parse(await api(`/messages/view?limit=${Math.min(limit, 200)}&sortorder=false&includeto=true`));
      const target = address.toLowerCase();
      return body.data
        .map((m) => ({
          providerId: m.messageId,
          providerRef: { folderId: m.folderId },
          fromEmail: m.fromAddress.toLowerCase(),
          fromName: m.sender,
          subject: m.subject,
          snippet: m.summary,
          receivedAt: new Date(Number(m.receivedTime)),
          to: m.toAddress.toLowerCase(),
        }))
        .filter((m) => (!since || m.receivedAt > since) && (!m.to || m.to.includes(target)) && m.fromEmail !== target)
        .map(({ to: _to, ...m }) => m)
        .sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
    },
    async get({ providerId, providerRef }): Promise<FullMessage> {
      const folder = providerRef.folderId;
      if (!folder) throw new Error("The message's folder is unknown.");
      const body = contentSchema.parse(await api(`/folders/${encodeURIComponent(folder)}/messages/${encodeURIComponent(providerId)}/content`));
      const html = body.data.content;
      const text = htmlToText(html);
      return { text, html: html || null, attachments: [] };
    },
    async send(m: OutgoingMail): Promise<void> {
      await api("/messages", { method: "POST", body: JSON.stringify({ fromAddress: m.from, toAddress: m.to, subject: m.subject, content: m.html, mailFormat: "html" }) });
    },
  };
}
