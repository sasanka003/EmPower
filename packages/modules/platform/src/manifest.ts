import { defineModule } from "@emlynk/module-kit";

/** Kernel: the organization itself — profile, branding, which modules it has. */
export const platformManifest = defineModule({
  key: "platform",
  name: "Platform",
  description: "The organization's profile and branding, and which modules it uses.",
  tier: "kernel",
  dependsOn: [],
  permissions: [
    {
      key: "platform.settings.manage",
      label: "Change organization settings",
      description: "The organization's name, time zone, language and branding.",
    },
  ],
  // An operator applied a starter kit: each module with a section imports it.
  emits: ["platform.starter_kit_applied"],
  nav: [
    { surface: "staff", label: "Home", href: "", icon: "home", section: "Overview", order: 0 },
    {
      surface: "staff",
      label: "Settings",
      href: "settings",
      icon: "settings",
      section: "Administration",
      order: 90,
      requires: { anyPermission: ["platform.settings.manage"] },
    },
  ],
});
