import { defineModule } from "@emlynk/module-kit";

/**
 * Mailbox: the hiring inbox (Zoho in production, Mailpit locally), synced in
 * the background, screened into jobs, with rate-limited replies.
 */
export const mailboxManifest = defineModule({
  key: "mailbox",
  name: "Mailbox",
  description: "Sync the hiring inbox, shortlist emails into jobs, and reply.",
  tier: "optional",
  dependsOn: [{ key: "platform" }, { key: "identity" }, { key: "notify" }, { key: "talent" }, { key: "hiring" }],
  permissions: [
    { key: "mailbox.messages.view", label: "Read the mailbox", description: "Read emails in the hiring inbox." },
    {
      key: "mailbox.messages.screen",
      label: "Screen emails",
      description: "Shortlist senders into jobs, reject, archive and reply. Shortlisting also needs Move candidates and Manage candidates.",
      implies: ["mailbox.messages.view"],
    },
    { key: "mailbox.settings.manage", label: "Connect mailboxes", description: "Connect, pause and set the sending rate of mailboxes." },
  ],
  nav: [
    { surface: "staff", label: "Mailbox", href: "mailbox", icon: "mail", section: "Hiring", order: 15, requires: { anyPermission: ["mailbox.messages.view"] } },
    {
      surface: "staff",
      label: "Mailbox settings",
      href: "mailbox/settings",
      icon: "settings",
      section: "Administration",
      order: 86,
      requires: { anyPermission: ["mailbox.settings.manage"] },
    },
  ],
  jobs: [
    // Queued every five minutes by pg_cron, one per connected mailbox.
    { queue: "mailbox_sync", handler: () => import("./server/handlers/sync"), maxAttempts: 3, batchSize: 2, timeoutMs: 40_000 },
    // Replies, spread to stay under each mailbox's rate.
    { queue: "mailbox_send", handler: () => import("./server/handlers/send"), maxAttempts: 5, batchSize: 10, timeoutMs: 20_000 },
  ],
});
