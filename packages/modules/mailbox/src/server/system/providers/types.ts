/** What every mail provider can do. Implementations are in this folder; `providerFor` picks one. */

export type ProviderMessage = {
  providerId: string;
  providerRef: Record<string, string>;
  fromEmail: string;
  fromName: string;
  subject: string;
  snippet: string;
  receivedAt: Date;
};

export type FullMessage = { text: string; html: string | null; attachments: { name: string; size: number }[] };

export type OutgoingMail = { from: string; to: string; subject: string; html: string; text: string };

export interface MailProvider {
  /** Messages to `address` received after `since` (all recent ones when null), oldest first, at most `limit`. */
  listSince(address: string, since: Date | null, limit: number): Promise<ProviderMessage[]>;
  get(message: Pick<ProviderMessage, "providerId" | "providerRef">): Promise<FullMessage>;
  send(mail: OutgoingMail): Promise<void>;
}

export class ProviderNotConfigured extends Error {
  constructor(provider: string) {
    super(`The ${provider} mailbox isn't configured on this server.`);
    this.name = "ProviderNotConfigured";
  }
}
