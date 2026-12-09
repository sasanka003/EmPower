import "server-only";

/**
 * Public contract of the hiring module: the only things other modules may
 * import (and only if their manifest lists "hiring" in dependsOn).
 */
export { getJob, listJobs, openJobOptions, jobTag, type Job, type JobSummary } from "./server/jobs";
export { addApplication, moveApplications } from "./server/pipeline";
export { getApplication, type ApplicationDetail } from "./server/applications";
export { getApplicationRef, getStepRef, type ApplicationRef } from "./server/system";
