import { defineModule } from "@emlynk/module-kit";

/** Kernel: tells people things — in the app (the bell) and by email (a queue), with the organization's email templates. */
export const notifyManifest = defineModule({
  key: "notify",
  name: "Notifications",
  description: "In-app notifications, transactional email and email templates.",
  tier: "kernel",
  dependsOn: [{ key: "platform" }, { key: "identity" }],
  permissions: [
    {
      key: "notify.templates.manage",
      label: "Manage email templates",
      description: "Write the emails sent to candidates from workflows, interviews and the mailbox.",
    },
  ],
  nav: [
    { surface: "staff", label: "Notifications", href: "notifications", icon: "bell", section: "Overview", order: 5 },
    {
      surface: "staff",
      label: "Email templates",
      href: "email-templates",
      icon: "mail",
      section: "Administration",
      order: 84,
      requires: { anyPermission: ["notify.templates.manage"] },
    },
  ],
  jobs: [
    {
      queue: "notify_email",
      handler: () => import("./server/handlers/send-email"),
      maxAttempts: 6,
      batchSize: 20,
    },
  ],
  subscribes: [{ event: "platform.starter_kit_applied", handler: () => import("./server/handlers/starter-kit") }],
});
