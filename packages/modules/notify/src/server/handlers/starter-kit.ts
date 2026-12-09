import "server-only";
import type { DomainEvent } from "@emlynk/module-kit";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { sanitizeEmailHtml, unknownPlaceholders } from "@emlynk/email/template";
import { runKitImport } from "@emlynk/platform/system";
import { notifyKitSchema } from "../../domain";

/** platform.starter_kit_applied: adds the kit's email templates. One with the same name or kit id is left as it is. */
export default async function handle(event: DomainEvent): Promise<void> {
  await runKitImport(event, "notify", async ({ section }) => {
    const { emailTemplates } = notifyKitSchema.parse(section ?? {});
    const db = createServiceClient().schema("notify");
    const existing = unwrap(await db.from("email_templates").select("name, kit_ref").eq("organization_id", event.orgId));
    const names = new Set(existing.map((t) => t.name));
    const refs = new Set(existing.map((t) => t.kit_ref).filter(Boolean));
    const problems: string[] = [];
    const add = emailTemplates.filter((t) => !names.has(t.name) && !refs.has(t.id));
    for (const t of add) {
      const unknown = unknownPlaceholders(`${t.subject}\n${t.body}`);
      if (unknown.length) problems.push(`${t.name}: uses ${unknown.map((k) => `{{${k}}}`).join(", ")}, which nothing fills in. Edit the template.`);
    }
    if (add.length) {
      unwrap(
        await db.from("email_templates").upsert(
          add.map((t) => ({ organization_id: event.orgId, name: t.name, subject: t.subject, format: t.format, body: t.format === "html" ? sanitizeEmailHtml(t.body) : t.body, kit_ref: t.id })),
          { onConflict: "organization_id,name", ignoreDuplicates: true },
        ),
      );
    }
    return { added: add.length, skipped: emailTemplates.length - add.length, problems };
  });
}
