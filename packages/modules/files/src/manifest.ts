import { defineModule } from "@emlynk/module-kit";

/**
 * Kernel: stored files. One private bucket, laid out as
 * org/<orgId>/<module>/<scope…>/<uuid>-<name>. No one reads or writes it
 * directly: modules authorize the request, then use @emlynk/files/system for
 * signed upload and download links.
 */
export const filesManifest = defineModule({
  key: "files",
  name: "Files",
  description: "Uploads and downloads for every module, kept per organization.",
  tier: "kernel",
  dependsOn: [{ key: "platform" }],
  permissions: [],
  jobs: [{ queue: "files_cleanup", handler: () => import("./server/handlers/cleanup"), maxAttempts: 5, batchSize: 50 }],
});
