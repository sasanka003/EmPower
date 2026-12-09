import { defineModule } from "@emlynk/module-kit";

/**
 * Interviews: open time slots with a panel; candidates entering an interview
 * step pick one with a personal link; calendar invitations; outcomes.
 */
export const interviewsManifest = defineModule({
  key: "interviews",
  name: "Interviews",
  description: "Interview slots, pick-a-time links, calendar invitations and outcomes.",
  tier: "optional",
  dependsOn: [{ key: "platform" }, { key: "identity" }, { key: "notify" }, { key: "talent" }, { key: "hiring" }],
  permissions: [
    { key: "interviews.interviews.view", label: "See interviews", description: "See every interview and slot. Panel members always see their own." },
    {
      key: "interviews.interviews.manage",
      label: "Schedule interviews",
      description: "Open slots, choose panels, postpone or cancel interviews, and record outcomes.",
      implies: ["interviews.interviews.view"],
    },
  ],
  nav: [{ surface: "staff", label: "Interviews", href: "interviews", icon: "calendar", section: "Hiring", order: 20 }],
  emits: ["interviews.updated"],
  subscribes: [{ event: "hiring.application_moved", handler: () => import("./server/handlers/application-moved") }],
});
