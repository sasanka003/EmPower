import { defineModule } from "@emlynk/module-kit";

/** Kernel: tells people things — in the app (the bell) and by email (a queue). */
export const notifyManifest = defineModule({
  key: "notify",
  name: "Notifications",
  description: "In-app notifications and transactional email.",
  tier: "kernel",
  dependsOn: [{ key: "identity" }],
  permissions: [],
  nav: [{ surface: "staff", label: "Notifications", href: "notifications", icon: "bell", section: "Overview", order: 5 }],
  jobs: [
    {
      queue: "notify_email",
      handler: () => import("./server/handlers/send-email"),
      maxAttempts: 6,
      batchSize: 20,
    },
  ],
});
