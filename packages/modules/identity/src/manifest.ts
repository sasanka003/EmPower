import { defineModule } from "@emlynk/module-kit";

/** Kernel: who is in the organization, what their roles let them do, and what they did. */
export const identityManifest = defineModule({
  key: "identity",
  name: "Team and access",
  description: "Members, roles and the audit log.",
  tier: "kernel",
  dependsOn: [{ key: "platform" }],
  permissions: [
    {
      key: "identity.team.manage",
      label: "Manage the team",
      description:
        "Invite and deactivate people and change their roles. Never Owner or Admin, and never a role with permissions they don't have themselves.",
    },
    {
      key: "identity.roles.manage",
      label: "Manage roles",
      description: "Create and edit custom roles, using only permissions they have themselves.",
    },
    { key: "identity.audit.view", label: "Read the audit log", description: "Who did what, and when." },
  ],
  nav: [
    { surface: "staff", label: "Team", href: "team", icon: "users", section: "Administration", order: 80, requires: { anyPermission: ["identity.team.manage"] } },
    { surface: "staff", label: "Roles", href: "roles", icon: "shield", section: "Administration", order: 81, requires: { anyPermission: ["identity.roles.manage"] } },
    { surface: "staff", label: "Audit log", href: "audit", icon: "scroll", section: "Administration", order: 85, requires: { anyPermission: ["identity.audit.view"] } },
  ],
  subscribes: [{ event: "platform.starter_kit_applied", handler: () => import("./server/handlers/starter-kit") }],
});
