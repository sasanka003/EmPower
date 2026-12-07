import "server-only";
import type { AuthContext } from "@emlynk/auth";
import { loadCatalogue, type Catalogue } from "./server/system";

/**
 * Public contract of the platform module: what other modules may call.
 * (Their package.json must list @emlynk/platform and their manifest must
 * depend on "platform".)
 */
export { updateOrgSettings } from "./server/services";
export type { Catalogue, CatalogueModule, CataloguePermission } from "./server/system";

/** The catalogue narrowed to the modules this org has switched on. */
export async function getCatalogue(ctx: Pick<AuthContext, "modules">): Promise<Catalogue> {
  const all = await loadCatalogue();
  const on = new Set<string>(ctx.modules);
  return {
    modules: all.modules.filter((m) => on.has(m.key)),
    permissions: all.permissions.filter((p) => on.has(p.module)),
  };
}
