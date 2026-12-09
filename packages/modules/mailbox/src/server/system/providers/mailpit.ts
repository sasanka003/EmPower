import "server-only";
import { z } from "zod";
import { sendEmail } from "@emlynk/email/transport";
import type { FullMessage, MailProvider, OutgoingMail, ProviderMessage } from "./types";

/**
 * Local development: Mailpit catches every email the stack sends, so the
 * "inbox" is the messages addressed to the mailbox's address. Replies go out
 * over SMTP (which locally is Mailpit too).
 */

const listSchema = z.object({
  messages: z.array(
    z.object({
      ID: z.string(),
      From: z.object({ Name: z.string().default(""), Address: z.string() }).nullable(),
      Subject: z.string().default(""),
      Created: z.string(),
      Snippet: z.string().default(""),
    }),
  ),
});
const messageSchema = z.object({
  Text: z.string().default(""),
  HTML: z.string().default(""),
  Attachments: z.array(z.object({ FileName: z.string(), Size: z.number() })).nullish(),
});

export function mailpitProvider(baseUrl: string): MailProvider {
  const api = async (path: string) => {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/v1${path}`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Mailpit answered ${res.status}`);
    return res.json() as Promise<unknown>;
  };
  return {
    async listSince(address: string, since: Date | null, limit: number): Promise<ProviderMessage[]> {
      const body = listSchema.parse(await api(`/search?query=${encodeURIComponent(`to:"${address}"`)}&limit=${Math.min(limit, 200)}`));
      return body.messages
        .filter((m) => m.From && (!since || new Date(m.Created) > since))
        .map((m) => ({
          providerId: m.ID,
          providerRef: {},
          fromEmail: m.From!.Address.toLowerCase(),
          fromName: m.From!.Name,
          subject: m.Subject,
          snippet: m.Snippet,
          receivedAt: new Date(m.Created),
        }))
        .sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
    },
    async get({ providerId }): Promise<FullMessage> {
      const m = messageSchema.parse(await api(`/message/${encodeURIComponent(providerId)}`));
      return { text: m.Text, html: m.HTML || null, attachments: (m.Attachments ?? []).map((a) => ({ name: a.FileName, size: a.Size })) };
    },
    async send(mail: OutgoingMail): Promise<void> {
      const sent = await sendEmail({ from: mail.from, to: mail.to, subject: mail.subject, html: mail.html, text: mail.text });
      if (!sent) throw new Error("SMTP isn't configured, so the reply couldn't be sent.");
    },
  };
}
