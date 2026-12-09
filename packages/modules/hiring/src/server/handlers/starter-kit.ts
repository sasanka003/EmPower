import "server-only";
import { randomUUID } from "node:crypto";
import type { DomainEvent } from "@emlynk/module-kit";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { assessmentIdsBySlug } from "@emlynk/assessments";
import { templateIdByKitRef } from "@emlynk/notify/system";
import { KitImportIncomplete, kitImportPending, runKitImport } from "@emlynk/platform/system";
import { hiringKitSchema } from "../../domain";

/** Rounds to wait for notify's and assessments' parts of the same kit before importing without them. */
const MAX_WAIT_ROUNDS = 20;

/**
 * platform.starter_kit_applied: adds the kit's workflow templates. Steps refer
 * to email templates and assessments from the same kit, so this waits until
 * those are imported. One with the same name or kit id is left as it is.
 */
export default async function handle(event: DomainEvent): Promise<void> {
  await runKitImport(event, "hiring", async ({ kit, section }, { round }) => {
    const { workflows } = hiringKitSchema.parse(section ?? {});
    if (!workflows.length) return { added: 0, skipped: 0, problems: [] };
    const waiting = await Promise.all(["notify", "assessments"].map((m) => kitImportPending(event.orgId, kit.id, m)));
    if (waiting.some(Boolean) && round < MAX_WAIT_ROUNDS) throw new KitImportIncomplete();

    const db = createServiceClient().schema("hiring");
    const existing = unwrap(await db.from("workflow_templates").select("name, kit_ref").eq("organization_id", event.orgId));
    const names = new Set(existing.map((w) => w.name));
    const refs = new Set(existing.map((w) => w.kit_ref).filter(Boolean));
    const slugs = await assessmentIdsBySlug(event.orgId, workflows.flatMap((w) => w.steps.map((s) => s.assessmentSlug ?? "")).filter(Boolean));
    const problems: string[] = [];
    let added = 0;

    for (const w of workflows) {
      if (names.has(w.name) || refs.has(w.id)) continue;
      const steps = [];
      for (const s of w.steps) {
        const emailTemplateId = s.emailTemplateRef ? await templateIdByKitRef(event.orgId, s.emailTemplateRef) : null;
        if (s.emailTemplateRef && !emailTemplateId) problems.push(`${w.name} › ${s.name}: its email template isn't in this organization, so the step sends no email.`);
        let assessmentId = s.assessmentSlug ? (slugs.get(s.assessmentSlug) ?? null) : null;
        let kind = s.kind;
        if (kind === "assessment" && !assessmentId) {
          problems.push(`${w.name} › ${s.name}: its assessment isn't in this organization, so it became a screening step.`);
          kind = "screening";
          assessmentId = null;
        }
        steps.push({
          name: s.name,
          kind,
          emailTemplateId,
          assessmentId: kind === "assessment" ? assessmentId : null,
          guideMd: s.guideMd,
          criteria: s.criteria.map((c) => ({ id: randomUUID(), description: c.description, marks: c.marks })),
        });
      }
      const { data, error } = await db
        .from("workflow_templates")
        .insert({ organization_id: event.orgId, name: w.name, description: w.description, kit_ref: w.id })
        .select("id")
        .single();
      if (error?.code === "23505") continue; // added meanwhile
      if (error) throw error;
      unwrap(await db.rpc("save_template_steps", { p_template_id: data.id, p_steps: steps }));
      added++;
    }
    return { added, skipped: workflows.length - added, problems };
  });
}
