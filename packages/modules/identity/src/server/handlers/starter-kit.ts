import "server-only";
import type { DomainEvent } from "@emlynk/module-kit";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { runKitImport } from "@emlynk/platform/system";
import { identityKitSchema, rolesToImport } from "../../domain";

/** platform.starter_kit_applied: adds the kit's preset roles that the organization doesn't have yet. */
export default async function handle(event: DomainEvent): Promise<void> {
  await runKitImport(event, "identity", async ({ section }) => {
    const { roles } = identityKitSchema.parse(section ?? {});
    const db = createServiceClient();
    const [existing, catalogue] = await Promise.all([
      db.schema("identity").from("roles").select("key").eq("organization_id", event.orgId),
      db.schema("platform").from("permission_catalogue").select("key"),
    ]);
    const plan = rolesToImport(roles, new Set(unwrap(existing).map((r) => r.key)), new Set(unwrap(catalogue).map((p) => p.key)));
    if (plan.add.length) {
      unwrap(
        await db
          .schema("identity")
          .from("roles")
          .upsert(
            plan.add.map((r) => ({ organization_id: event.orgId, key: r.key, name: r.name, description: r.description, permissions: r.permissions })),
            { onConflict: "organization_id,key", ignoreDuplicates: true },
          ),
      );
    }
    return { added: plan.add.length, skipped: plan.skipped, problems: plan.problems };
  });
}
