import "server-only";

/**
 * Public contract of the talent module: the only things other modules may
 * import (and only if their manifest lists "talent" in dependsOn).
 */
export { getCandidate, getCandidates, type Candidate } from "./server/queries";
export { candidatesTag, ensureCandidate, inviteToPortal } from "./server/services";
export {
  getPortalCandidateForAction,
  requirePortalCandidate,
  requirePortalOrg,
  resolvePortal,
  type PortalContext,
  type PortalResolution,
} from "./server/portal";
export { candidateContact, candidateNames, emailBrand, getPortalOrg, portalLinkFor, sendPortalInvite } from "./server/system";
export { fullName, tidyName, toE164 } from "./domain";
