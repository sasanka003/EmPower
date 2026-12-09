import "server-only";
import { AppError } from "@emlynk/core";
import { createServiceClient } from "@emlynk/db/service";
import { unwrap } from "@emlynk/auth/server";
import { starterKitSchema, type KitFile, type KitImportStatus, type KitImportSummary } from "../../domain";

/**
 * Starter kits, for the console (after requireOperator) and for modules'
 * import handlers. Loading a kit is a script (tooling/scripts/kit-load.ts).
 */
const db = () => createServiceClient().schema("platform");

export type KitSummary = { id: string; key: string; name: string; description: string; exportedAt: string | null; loadedAt: string; sections: string[]; fileCount: number };

export async function listStarterKits(): Promise<KitSummary[]> {
  const rows = unwrap(await db().from("starter_kits").select("id, key, name, description, content, exported_at, loaded_at").order("name").limit(100));
  return rows.map((r) => {
    const kit = starterKitSchema.safeParse(r.content);
    return {
      id: r.id,
      key: r.key,
      name: r.name,
      description: r.description,
      exportedAt: r.exported_at,
      loadedAt: r.loaded_at,
      sections: kit.success ? Object.keys(kit.data.sections).sort() : [],
      fileCount: kit.success ? kit.data.files.length : 0,
    };
  });
}

export type KitImportRow = {
  kitId: string;
  kitName: string;
  module: string;
  status: KitImportStatus;
  summary: Partial<KitImportSummary>;
  error: string | null;
  requestedAt: string;
  finishedAt: string | null;
};

export async function listKitImports(orgId: string): Promise<KitImportRow[]> {
  const rows = unwrap(
    await db()
      .from("kit_imports")
      .select("kit_id, module_key, status, summary, error, requested_at, finished_at, starter_kits(name)")
      .eq("organization_id", orgId)
      .order("requested_at", { ascending: false })
      .order("module_key")
      .limit(100),
  );
  return rows.map((r) => ({
    kitId: r.kit_id,
    kitName: r.starter_kits?.name ?? "",
    module: r.module_key,
    status: r.status as KitImportStatus,
    summary: r.summary as Partial<KitImportSummary>,
    error: r.error,
    requestedAt: r.requested_at,
    finishedAt: r.finished_at,
  }));
}

/** Queues each module's import. Returns the modules queued (sections the org has switched on). */
export async function applyStarterKit(orgId: string, kitId: string, actorId: string | null): Promise<string[]> {
  const { data, error } = await db().rpc("apply_starter_kit", { p_org: orgId, p_kit: kitId, p_actor: actorId as string });
  if (error) throw error.code === "P0002" ? AppError.notFound("That starter kit doesn't exist.") : AppError.internal("Couldn't apply the starter kit.", error);
  return data ?? [];
}

export type KitSection = { kit: { id: string; key: string; name: string }; section: unknown; files: Map<string, KitFile> };

/**
 * A module's part of a kit, if this organization is waiting for it. Null when
 * there's nothing to do (no pending import: already done, or never applied).
 */
export async function pendingKitSection(orgId: string, kitId: string, moduleKey: string): Promise<KitSection | null> {
  const pending = unwrap(
    await db().from("kit_imports").select("status").eq("organization_id", orgId).eq("kit_id", kitId).eq("module_key", moduleKey).eq("status", "pending").maybeSingle(),
  );
  if (!pending) return null;
  const row = unwrap(await db().from("starter_kits").select("id, key, name, content").eq("id", kitId).maybeSingle());
  if (!row) return null;
  const kit = starterKitSchema.parse(row.content);
  return { kit: { id: row.id, key: row.key, name: row.name }, section: kit.sections[moduleKey], files: new Map(kit.files.map((f) => [f.id, f])) };
}

export async function finishKitImport(orgId: string, kitId: string, moduleKey: string, result: { summary: KitImportSummary } | { error: string }): Promise<void> {
  const failed = "error" in result;
  unwrap(
    await db()
      .from("kit_imports")
      .update({
        status: failed ? "failed" : "done",
        summary: failed ? {} : result.summary,
        error: failed ? result.error.slice(0, 2000) : null,
        finished_at: new Date().toISOString(),
      })
      .eq("organization_id", orgId)
      .eq("kit_id", kitId)
      .eq("module_key", moduleKey),
  );
}

/**
 * Thrown by an import that ran out of time after making progress. The event
 * is published again, so the import carries on in a fresh delivery from where
 * it stopped (imports skip what they already added).
 */
/** Whether another module's part of a kit is still waiting to be imported into the organization. */
export async function kitImportPending(orgId: string, kitId: string, moduleKey: string): Promise<boolean> {
  const row = unwrap(
    await db().from("kit_imports").select("status").eq("organization_id", orgId).eq("kit_id", kitId).eq("module_key", moduleKey).eq("status", "pending").maybeSingle(),
  );
  return row !== null;
}

export class KitImportIncomplete extends Error {
  constructor() {
    super("The import ran out of time and continues in the next worker run.");
    this.name = "KitImportIncomplete";
  }
}

/**
 * The body of every module's `platform.starter_kit_applied` handler: finds the
 * module's pending section, imports it, and records the outcome. A failure is
 * recorded rather than retried: the operator sees it in the console and can
 * apply the kit again (imports skip what they already added).
 */
export async function runKitImport(
  event: { orgId: string; payload: unknown },
  moduleKey: string,
  importSection: (kit: KitSection, run: { round: number }) => Promise<KitImportSummary>,
): Promise<void> {
  const payload = event.payload as { kitId?: unknown; round?: unknown } | null;
  const kitId = payload?.kitId;
  if (typeof kitId !== "string") return;
  // How many times the import has been continued (KitImportIncomplete), from 0.
  const round = typeof payload?.round === "number" ? payload.round : 0;
  const kit = await pendingKitSection(event.orgId, kitId, moduleKey);
  if (!kit) return;
  try {
    await finishKitImport(event.orgId, kitId, moduleKey, { summary: await importSection(kit, { round }) });
  } catch (error) {
    if (error instanceof KitImportIncomplete) {
      const { error: publishError } = await createServiceClient()
        .schema("jobs")
        .rpc("publish_event", { p_type: "platform.starter_kit_applied", p_org: event.orgId, p_payload: { kitId, round: round + 1 } });
      if (publishError) throw publishError;
      return;
    }
    await finishKitImport(event.orgId, kitId, moduleKey, { error: error instanceof Error ? error.message : String(error) });
  }
}
