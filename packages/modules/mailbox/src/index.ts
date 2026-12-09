import "server-only";

/**
 * Public contract of the mailbox module: the only things other modules may
 * import (and only if their manifest lists "mailbox" in dependsOn).
 */
export { listMessages, getMessage, type Message, type MessageSummary } from "./server/messages";
