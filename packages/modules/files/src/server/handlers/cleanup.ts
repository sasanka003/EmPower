import "server-only";
import { z } from "zod";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { BUCKET } from "../system";

const payload = z.object({ fileId: z.uuid() });

/**
 * files_cleanup: runs a day after an upload was prepared. If nobody confirmed
 * it (the tab closed, the check failed half-way), the object and its row go.
 * Idempotent: a ready or already-deleted file is left alone.
 */
export default async function handle(message: unknown): Promise<void> {
  const { fileId } = payload.parse(message);
  const service = createServiceClient();
  const row = unwrap(await service.schema("files").from("objects").select("id, path, status").eq("id", fileId).maybeSingle());
  if (!row || row.status !== "pending") return;
  const { error } = await service.storage.from(BUCKET).remove([row.path]);
  if (error) throw new Error(`files_cleanup: storage remove failed: ${error.message}`);
  unwrap(await service.schema("files").from("objects").delete().eq("id", row.id).eq("status", "pending"));
}
