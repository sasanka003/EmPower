import { defineModule } from "@emlynk/module-kit";

/**
 * Talent: the organization's candidates, and the candidate portal they sign
 * in to (<org>.<portal domain>). Assessments, hiring and documents build on it.
 */
export const talentManifest = defineModule({
  key: "talent",
  name: "Talent",
  description: "Candidates and the candidate portal.",
  tier: "optional",
  dependsOn: [{ key: "platform" }, { key: "identity" }, { key: "notify" }],
  permissions: [
    {
      key: "talent.candidates.view",
      label: "See candidates",
      description: "Open the candidate list and each candidate's details.",
    },
    {
      key: "talent.candidates.manage",
      label: "Manage candidates",
      description: "Add and edit candidates, and invite them to the candidate portal.",
      implies: ["talent.candidates.view"],
    },
  ],
  nav: [
    {
      surface: "staff",
      label: "Candidates",
      href: "talent",
      icon: "id-card",
      section: "Hiring",
      order: 20,
      requires: { anyPermission: ["talent.candidates.view"] },
    },
  ],
});
