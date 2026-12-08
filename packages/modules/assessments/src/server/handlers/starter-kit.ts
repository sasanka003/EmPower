import "server-only";
import { randomUUID } from "node:crypto";
import type { DomainEvent, JobContext } from "@emlynk/module-kit";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { KitImportIncomplete, runKitImport } from "@emlynk/platform/system";
import { draftFileIds, missingKitFiles, parseKitAssessments, remapDraftFiles } from "../../domain";
import { copyKitFiles } from "../system";

/** Leaves this much of the job's time for recording the outcome. */
const MARGIN_MS = 4_000;

/**
 * platform.starter_kit_applied: adds the kit's assessments as unpublished
 * drafts, with their own copies of the files. One already there (same slug)
 * is skipped, so applying again only adds what's missing. A long kit
 * continues in a fresh delivery when this one runs out of time.
 */
export default async function handle(event: DomainEvent, job: JobContext): Promise<void> {
  await runKitImport(event, "assessments", async ({ kit, section, files }) => {
    const { valid, problems } = parseKitAssessments(section);
    const db = createServiceClient().schema("assessments");
    const existing = new Set(unwrap(await db.from("assessments").select("slug").eq("organization_id", event.orgId).in("slug", valid.map((a) => a.slug))).map((r) => r.slug));
    let added = 0;
    let skipped = 0;

    for (const item of valid) {
      if (existing.has(item.slug)) {
        skipped++;
        continue;
      }
      const missing = missingKitFiles(item.draft, new Set(files.keys()));
      if (missing.length) {
        skipped++;
        problems.push(`${item.title}: the kit is missing ${missing.length} of its files, so it wasn't added.`);
        continue;
      }
      // Out of time: continue in a fresh delivery, but only after progress (a huge item still gets its try).
      if (added > 0 && Date.now() > job.deadline - MARGIN_MS) throw new KitImportIncomplete();

      const id = randomUUID();
      const imageIds = new Set(item.draft.images.map((i) => i.fileId));
      const map = await copyKitFiles({ orgId: event.orgId, kitId: kit.id, files: draftFileIds(item.draft).map((f) => files.get(f)!), toAssessmentId: id, imageIds });
      const { error } = await db.from("assessments").insert({ id, organization_id: event.orgId, title: item.title, slug: item.slug, draft: remapDraftFiles(item.draft, map) });
      // Another delivery got there first: its copy stands (ours leaves unused files for cleanup).
      if (error?.code === "23505") skipped++;
      else if (error) throw error;
      else added++;
    }
    return { added, skipped, problems };
  });
}
