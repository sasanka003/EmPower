/**
 * Loads a starter kit into EMPOWER: `pnpm kit:load <folder>`.
 *
 * The folder holds `kit.json` and `files/<file id>` (what tooling/export-legacy
 * writes). Loading the same key again replaces the kit's content and files;
 * organizations that already imported it keep what they have.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY. The package script
 * reads apps/web/.env.local; for another environment, set them in the shell
 * and run `pnpm exec tsx tooling/scripts/kit-load.ts <folder>`.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { kitFilePath } from "@emlynk/files/domain";
import { starterKitSchema } from "@emlynk/platform/domain";

const BUCKET = "org-files";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const dir = process.argv[2] ? resolve(process.argv[2]) : fail("Usage: pnpm kit:load <folder with kit.json>");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? fail("NEXT_PUBLIC_SUPABASE_URL is not set.");
const key = process.env.SUPABASE_SECRET_KEY ?? fail("SUPABASE_SECRET_KEY is not set.");

const parsed = starterKitSchema.safeParse(JSON.parse(readFileSync(join(dir, "kit.json"), "utf8")));
if (!parsed.success) fail(`kit.json is not a valid starter kit:\n${parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n")}`);
const kit = parsed.data;

// Every file is there and is what kit.json says it is, before anything is written.
const bytes = new Map<string, Buffer>();
for (const f of kit.files) {
  const data = readFileSync(join(dir, "files", f.id));
  if (data.byteLength !== f.sizeBytes) fail(`files/${f.id} (${f.fileName}) is ${data.byteLength} bytes; kit.json says ${f.sizeBytes}.`);
  if (createHash("sha256").update(data).digest("hex") !== f.sha256) fail(`files/${f.id} (${f.fileName}) doesn't match its sha256.`);
  bytes.set(f.id, data);
}

const db = createClient(url, key, { auth: { persistSession: false } });
const { data: row, error } = await db
  .schema("platform")
  .from("starter_kits")
  .upsert(
    { key: kit.key, name: kit.name, description: kit.description, format: kit.format, content: kit, exported_at: kit.exportedAt, loaded_at: new Date().toISOString() },
    { onConflict: "key" },
  )
  .select("id")
  .single();
if (error || !row) fail(`Couldn't save the kit: ${error?.message}`);

let uploaded = 0;
for (const f of kit.files) {
  const { error: upload } = await db.storage.from(BUCKET).upload(kitFilePath(row.id, f.id), bytes.get(f.id)!, { contentType: f.mime, upsert: true });
  if (upload) fail(`Couldn't upload ${f.fileName}: ${upload.message}`);
  uploaded++;
}

console.log(`Loaded starter kit "${kit.name}" (${kit.key}): sections ${Object.keys(kit.sections).join(", ") || "none"}, ${uploaded} files.`);
