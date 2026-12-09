import "server-only";
import { z } from "zod";
import type { ProviderKey } from "../../../domain";
import { mailpitProvider } from "./mailpit";
import { ProviderNotConfigured, type MailProvider } from "./types";
import { zohoProvider } from "./zoho";

export * from "./types";

const env = z.object({
  MAILPIT_API_URL: z.url().optional(),
  ZOHO_CLIENT_ID: z.string().min(1).optional(),
  ZOHO_CLIENT_SECRET: z.string().min(1).optional(),
  ZOHO_REFRESH_TOKEN: z.string().min(1).optional(),
  ZOHO_ACCOUNT_ID: z.string().min(1).optional(),
  ZOHO_REGION: z.string().regex(/^[a-z.]{2,8}$/).default("com"),
});

/** The provider for a connected mailbox, configured from the environment. */
export function providerFor(provider: ProviderKey): MailProvider {
  const e = env.parse(process.env);
  if (provider === "mailpit") {
    if (process.env.NODE_ENV === "production" && !e.MAILPIT_API_URL) throw new ProviderNotConfigured("Mailpit");
    return mailpitProvider(e.MAILPIT_API_URL ?? "http://127.0.0.1:55424");
  }
  if (!e.ZOHO_CLIENT_ID || !e.ZOHO_CLIENT_SECRET || !e.ZOHO_REFRESH_TOKEN || !e.ZOHO_ACCOUNT_ID) throw new ProviderNotConfigured("Zoho");
  return zohoProvider({ clientId: e.ZOHO_CLIENT_ID, clientSecret: e.ZOHO_CLIENT_SECRET, refreshToken: e.ZOHO_REFRESH_TOKEN, accountId: e.ZOHO_ACCOUNT_ID, region: e.ZOHO_REGION });
}
