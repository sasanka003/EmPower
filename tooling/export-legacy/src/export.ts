/**
 * One-off export of the old system's reusable configuration as a starter kit
 * (ADR 0006): `pnpm --filter @emlynk/export-legacy export`.
 *
 * Reads emlynk-talent with select queries and storage downloads only; it
 * never writes there. Writes `out/<kit key>/kit.json` and `files/<id>`, which
 * `pnpm kit:load tooling/export-legacy/out/<kit key>` then loads into EMPOWER.
 *
 * Sections:
 *   identity     preset roles (permissions mapped; the old keys kept)
 *   assessments  each assessment's latest published version, as a draft
 *   mailbox      email templates (for Phase 2)
 *   hiring       workflow templates (for Phase 2)
 *   documents    document templates (for Phase 3)
 * A section for a module that doesn't exist yet waits in the kit until it does.
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { KIT_FORMAT, starterKitSchema, type KitFile } from "@emlynk/platform/domain";
import { toKitAssessment, toKitRoles, type NeededFile, type OldImage, type OldRole, type OldSnapshot } from "./transform";

const OLD_BUCKET = "assessment-materials";

function need(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`${name} is not set. Copy tooling/export-legacy/.env.example to .env and fill it in.`);
    process.exit(1);
  }
  return value;
}

const old = createClient(need("LEGACY_SUPABASE_URL"), need("LEGACY_SUPABASE_SERVICE_KEY"), { auth: { persistSession: false } });
const kitKey = process.env.KIT_KEY?.trim() || "emlynk";
const kitName = process.env.KIT_NAME?.trim() || "EMLYNK starter kit";
const outDir = fileURLToPath(new URL(`../out/${kitKey}/`, import.meta.url));

/** Every row of a table, 1000 at a time. Select only: this is the old production database. */
async function all<T>(table: string, columns: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await old.from(table).select(columns).order("id").range(from, from + 999);
    if (error) throw new Error(`Reading ${table}: ${error.message}`);
    rows.push(...(data as T[]));
    if (data.length < 1000) return rows;
  }
}

const problems: string[] = [];

// Roles ----------------------------------------------------------------------
const roles = toKitRoles(await all<OldRole & { id: string }>("roles", "id, key, name, description, permissions, is_system"));

// Assessments: the latest published version of each ---------------------------
type OldAssessment = { id: string; slug: string; title: string; current_version_id: string | null };
const assessmentRows = await all<OldAssessment>("assessments", "id, slug, title, current_version_id");
const versions = new Map(
  (await all<{ id: string; snapshot: OldSnapshot }>("assessment_versions", "id, snapshot")).map((v) => [v.id, v.snapshot]),
);
const images = new Map((await all<OldImage>("assessment_images", "id, file_name, size_bytes")).map((i) => [i.id, i]));

const kitAssessments: unknown[] = [];
const needed = new Map<string, NeededFile>();
for (const a of assessmentRows) {
  const snapshot = a.current_version_id ? versions.get(a.current_version_id) : undefined;
  if (!snapshot) {
    problems.push(`"${a.title}" was never published, so it isn't in the kit.`);
    continue;
  }
  try {
    const { assessment, files } = toKitAssessment(a.slug, snapshot, images);
    kitAssessments.push(assessment);
    for (const f of files) needed.set(f.id, f);
  } catch (error) {
    problems.push(`"${a.title}" couldn't be converted: ${error instanceof Error ? error.message.slice(0, 300) : String(error)}`);
  }
}

// Templates for later phases, kept as they are --------------------------------
const emailTemplates = await all("email_templates", "id, name, subject, body, format");
const workflowTemplates = await all<{ id: string }>("workflow_templates", "id, name, description, archived");
const workflowSteps = await all<{ id: string; template_id: string }>("workflow_template_steps", "id, template_id, position, name, kind, email_template_id, assessment_id");
const stepCriteria = await all<{ step_id: string }>("workflow_step_criteria", "id, step_id, position, description, marks");
const documentTemplates = await all("document_templates", "id, doc_type, name, title, letterhead, body, requires_signature, active");

// Files: download, hash, write --------------------------------------------------
rmSync(outDir, { recursive: true, force: true });
mkdirSync(join(outDir, "files"), { recursive: true });
const kitFiles: KitFile[] = [];
for (const f of needed.values()) {
  const { data, error } = await old.storage.from(OLD_BUCKET).download(f.storagePath);
  if (error || !data) {
    problems.push(`${f.fileName}: couldn't download (${error?.message ?? "no data"}). Assessments using it are skipped on import.`);
    continue;
  }
  const bytes = Buffer.from(await data.arrayBuffer());
  writeFileSync(join(outDir, "files", f.id), bytes);
  kitFiles.push({ id: f.id, fileName: f.fileName, mime: f.mime, sizeBytes: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") });
}

const kit = starterKitSchema.parse({
  format: KIT_FORMAT,
  key: kitKey,
  name: kitName,
  description: "Roles, assessments and templates carried over from the previous EMLYNK system.",
  source: "emlynk-talent export",
  exportedAt: new Date().toISOString(),
  files: kitFiles,
  sections: {
    identity: { roles },
    assessments: { assessments: kitAssessments },
    mailbox: { emailTemplates },
    hiring: {
      workflowTemplates: workflowTemplates.map((t) => ({
        ...t,
        steps: workflowSteps.filter((s) => s.template_id === t.id).map((s) => ({ ...s, criteria: stepCriteria.filter((c) => c.step_id === s.id) })),
      })),
    },
    documents: { documentTemplates },
  },
});
writeFileSync(join(outDir, "kit.json"), `${JSON.stringify(kit, null, 2)}\n`);

console.log(`Wrote ${join(outDir, "kit.json")}`);
console.log(
  `  ${roles.length} roles, ${kitAssessments.length} assessments, ${kitFiles.length} files, ${emailTemplates.length} email templates, ${workflowTemplates.length} workflow templates, ${documentTemplates.length} document templates`,
);
if (problems.length) console.log(`  Problems:\n${problems.map((p) => `    - ${p}`).join("\n")}`);
console.log(`Next: pnpm kit:load tooling/export-legacy/out/${kitKey}`);
