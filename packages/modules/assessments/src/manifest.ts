import { defineModule } from "@emlynk/module-kit";

/**
 * Assessments: staff build an assessment as a draft and publish immutable
 * versions; candidates (talent) take a version in the candidate portal; it is
 * scored automatically (multiple choice), by AI against the rubric, and by
 * reviewers.
 */
export const assessmentsManifest = defineModule({
  key: "assessments",
  name: "Assessments",
  description: "Build assessments, invite candidates, and score their work.",
  tier: "optional",
  dependsOn: [{ key: "platform" }, { key: "files" }, { key: "talent" }],
  permissions: [
    {
      key: "assessments.assessments.view",
      label: "See assessments",
      description: "Open assessments, their tasks, questions and rubrics.",
    },
    {
      key: "assessments.assessments.manage",
      label: "Build assessments",
      description: "Create, edit, publish and duplicate assessments, and open or close them to candidates.",
      implies: ["assessments.assessments.view"],
    },
  ],
  nav: [
    {
      surface: "staff",
      label: "Assessments",
      href: "assessments",
      icon: "clipboard",
      section: "Hiring",
      order: 30,
      requires: { anyPermission: ["assessments.assessments.view"] },
    },
  ],
});
