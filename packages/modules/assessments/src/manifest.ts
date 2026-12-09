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
  dependsOn: [{ key: "platform" }, { key: "identity" }, { key: "notify" }, { key: "files" }, { key: "talent" }],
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
    {
      key: "assessments.invites.manage",
      label: "Invite candidates",
      description: "Invite candidates to take an assessment. Adding new candidates also needs Manage candidates.",
      implies: ["assessments.assessments.view"],
    },
    {
      key: "assessments.submissions.view",
      label: "See submissions",
      description: "Open candidates' answers, files, scores and activity.",
      implies: ["assessments.assessments.view"],
    },
    {
      key: "assessments.submissions.review",
      label: "Score submissions",
      description: "Score answers, run AI scoring again, and mark submissions reviewed.",
      implies: ["assessments.submissions.view"],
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
    {
      surface: "staff",
      label: "Submissions",
      href: "submissions",
      icon: "scroll",
      section: "Hiring",
      order: 31,
      requires: { anyPermission: ["assessments.submissions.view"] },
    },
    { surface: "portal", label: "Assessments", href: "assessments", icon: "clipboard", section: "Portal", order: 10 },
  ],
  jobs: [
    // Delayed until each attempt's deadline (plus grace): submits whatever was saved.
    { queue: "assessments_finalize", handler: () => import("./server/handlers/finalize"), maxAttempts: 10 },
    // After a submission: automatic marks, AI scoring requests, the receipt email.
    { queue: "assessments_submitted", handler: () => import("./server/handlers/submitted") },
    // One task's AI score.
    { queue: "assessments_score", handler: () => import("./server/handlers/score"), maxAttempts: 4, batchSize: 3, timeoutMs: 40_000 },
  ],
  emits: ["assessments.candidate_invited"],
  subscribes: [
    { event: "platform.starter_kit_applied", handler: () => import("./server/handlers/starter-kit") },
    // A candidate entering a hiring step of kind "assessment" is invited to its assessment.
    { event: "hiring.application_moved", handler: () => import("./server/handlers/application-moved") },
  ],
});
