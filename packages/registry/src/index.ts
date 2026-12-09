import { createRegistry } from "@emlynk/module-kit";
import { assessmentsManifest } from "@emlynk/assessments/manifest";
import { hiringManifest } from "@emlynk/hiring/manifest";
import { interviewsManifest } from "@emlynk/interviews/manifest";
import { mailboxManifest } from "@emlynk/mailbox/manifest";
import { talentManifest } from "@emlynk/talent/manifest";
import { filesManifest } from "@emlynk/files/manifest";
import { identityManifest } from "@emlynk/identity/manifest";
import { notifyManifest } from "@emlynk/notify/manifest";
import { platformManifest } from "@emlynk/platform/manifest";

/**
 * Every module installed in this build. Adding a module = one line here
 * (the module generator writes it), then `pnpm catalogue:sync`.
 *
 * Order doesn't matter: the registry sorts dependencies first and refuses
 * cycles, unknown dependencies and duplicate permissions at load time.
 */
export const registry = createRegistry([
  // kernel
  platformManifest,
  identityManifest,
  notifyManifest,
  filesManifest,
  // optional modules (Phase 1+): talent, assessments, hiring, interviews, mailbox,
  // documents, people, onboarding, leave, payroll
  talentManifest,
  assessmentsManifest,
  hiringManifest,
  interviewsManifest,
  mailboxManifest,
]);
