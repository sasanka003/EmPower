import "server-only";

/**
 * Public contract of the assessments module: the only things other modules may
 * import (and only if their manifest lists "assessments" in dependsOn).
 */
export { getAssessment, listAssessments, type Assessment, type AssessmentSummary } from "./server/queries";
export { assessmentsTag } from "./server/services";
export type { AssessmentStatus, Draft, Snapshot } from "./domain";
export { assessmentIdsBySlug } from "./server/system";
