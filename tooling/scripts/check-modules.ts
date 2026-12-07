/**
 * Module boundary checks that lint can't express:
 *   - every module folder is registered, named after its key, and vice versa
 *   - a module's package.json may only depend on modules its manifest dependsOn
 *     (pnpm's strict node_modules then makes any other import fail to resolve)
 *   - every module's Postgres schema is exposed in supabase/config.jsonc
 *   - deep imports into another module (`@emlynk/x/src/...`) are impossible:
 *     package.json "exports" only publishes index, manifest, domain, web, system
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { registry } from "@emlynk/registry";

const root = fileURLToPath(new URL("../../", import.meta.url));
const problems: string[] = [];
const moduleKeys = new Set(registry.modules.map((m) => m.key));
const ALLOWED_EXPORTS = new Set([".", "./manifest", "./domain", "./web", "./system"]);

const dirs = readdirSync(`${root}packages/modules`, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

for (const dir of dirs) {
  const pkg = JSON.parse(readFileSync(`${root}packages/modules/${dir}/package.json`, "utf8")) as {
    name: string;
    dependencies?: Record<string, string>;
    exports?: Record<string, string>;
  };
  const manifest = registry.get(dir);
  if (!manifest) {
    problems.push(`packages/modules/${dir} is not in packages/registry/src/index.ts`);
    continue;
  }
  if (pkg.name !== `@emlynk/${dir}`) problems.push(`packages/modules/${dir}: package name must be @emlynk/${dir}`);

  const declared = new Set(manifest.dependsOn.map((d) => d.key));
  for (const dep of Object.keys(pkg.dependencies ?? {})) {
    const key = dep.replace(/^@emlynk\//, "");
    if (dep.startsWith("@emlynk/") && moduleKeys.has(key) && !declared.has(key)) {
      problems.push(`@emlynk/${dir} depends on module "${key}" but its manifest doesn't list it in dependsOn`);
    }
  }
  for (const exp of Object.keys(pkg.exports ?? {})) {
    if (!ALLOWED_EXPORTS.has(exp)) problems.push(`@emlynk/${dir} exports "${exp}"; modules may only export ${[...ALLOWED_EXPORTS].join(", ")}`);
  }
}
for (const key of moduleKeys) {
  if (!dirs.includes(key)) problems.push(`module "${key}" is registered but packages/modules/${key} doesn't exist`);
}

// Exposed schemas (jsonc: strip comments before parsing).
const config = readFileSync(`${root}supabase/config.jsonc`, "utf8")
  .replace(/^\s*\/\/.*$/gm, "")
  .replace(/,(\s*[}\]])/g, "$1");
const schemas = new Set<string>((JSON.parse(config) as { api: { schemas: string[] } }).api.schemas);
for (const key of moduleKeys) {
  if (!schemas.has(key)) problems.push(`schema "${key}" isn't exposed: add it to api.schemas in supabase/config.jsonc`);
}

if (problems.length) {
  console.error(`Module checks failed:\n  - ${problems.join("\n  - ")}`);
  process.exit(1);
}
console.log(`Module checks passed (${dirs.length} modules).`);
