import { defineModule } from "@emlynk/module-kit";

/**
 * Hiring: workflow templates (the steps a role's candidates go through),
 * jobs with their own copy of those steps, applications moving through them,
 * and evaluations against each step's criteria.
 */
export const hiringManifest = defineModule({
  key: "hiring",
  name: "Hiring",
  description: "Jobs, workflows, the candidate pipeline and evaluations.",
  tier: "optional",
  dependsOn: [{ key: "platform" }, { key: "identity" }, { key: "notify" }, { key: "talent" }, { key: "assessments", optional: true }],
  permissions: [
    { key: "hiring.jobs.view", label: "See jobs", description: "Open jobs, their pipelines, candidates' timelines and evaluations." },
    {
      key: "hiring.jobs.manage",
      label: "Manage jobs",
      description: "Create jobs, change their steps, and open or close them.",
      implies: ["hiring.jobs.view"],
    },
    {
      key: "hiring.workflows.manage",
      label: "Manage workflows",
      description: "Write the workflow templates new jobs start from.",
      implies: ["hiring.jobs.view"],
    },
    {
      key: "hiring.applications.manage",
      label: "Move candidates",
      description: "Add candidates to jobs, move them between steps, reject or hire them. Adding new candidates also needs Manage candidates.",
      implies: ["hiring.jobs.view"],
    },
    {
      key: "hiring.applications.evaluate",
      label: "Evaluate candidates",
      description: "Mark candidates against a step's criteria.",
      implies: ["hiring.jobs.view"],
    },
  ],
  nav: [
    { surface: "staff", label: "Jobs", href: "jobs", icon: "briefcase", section: "Hiring", order: 10, requires: { anyPermission: ["hiring.jobs.view"] } },
    {
      surface: "staff",
      label: "Workflows",
      href: "workflows",
      icon: "scroll",
      section: "Administration",
      order: 82,
      requires: { anyPermission: ["hiring.workflows.manage"] },
    },
  ],
  jobs: [{ queue: "hiring_bulk_move", handler: () => import("./server/handlers/bulk-move"), maxAttempts: 5, batchSize: 2, timeoutMs: 30_000 }],
  emits: ["hiring.application_moved"],
  subscribes: [
    { event: "hiring.application_moved", handler: () => import("./server/handlers/moved") },
    { event: "platform.starter_kit_applied", handler: () => import("./server/handlers/starter-kit") },
    { event: "assessments.candidate_invited", handler: () => import("./server/handlers/timeline") },
    { event: "interviews.updated", handler: () => import("./server/handlers/timeline") },
  ],
});
