import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PlopTypes } from "@turbo/gen";

/**
 * `pnpm gen:module` scaffolds a module that works end to end: package, manifest,
 * domain + test, queries, services, a list page with a create form, a
 * migration (schema, table, indexes, RLS), a pgTAP tenancy test, the route in
 * apps/web, and its registration everywhere the platform needs it.
 *
 * Templates are plain files with __tokens__ (not Handlebars), so TSX and SQL
 * braces need no escaping.
 */

type Answers = { key: string; name: string; description: string; entity: string; entities: string };

const pascal = (s: string) => s.replace(/(^|_)([a-z])/g, (_, __, c: string) => c.toUpperCase());

function tokens(a: Answers): [string, string][] {
  const now = new Date();
  const ts = now.toISOString().replace(/[-:T]/g, "").slice(0, 14);
  return [
    ["__Entities__", pascal(a.entities)],
    ["__entities__", a.entities],
    ["__Entity__", pascal(a.entity)],
    ["__entity__", a.entity],
    ["__key__", a.key],
    ["__name__", a.name],
    ["__description__", a.description],
    ["__timestamp__", ts],
  ];
}

const fill = (text: string, t: [string, string][]) => t.reduce((s, [from, to]) => s.split(from).join(to), text);

function write(file: string, content: string) {
  if (existsSync(file)) throw new Error(`${file} already exists`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function copyTree(from: string, to: string, t: [string, string][], written: string[]) {
  for (const name of readdirSync(from)) {
    const src = path.join(from, name);
    const dest = path.join(to, fill(name.replace(/\.tmpl$/, ""), t));
    if (statSync(src).isDirectory()) copyTree(src, dest, t, written);
    else {
      write(dest, fill(readFileSync(src, "utf8"), t));
      written.push(dest);
    }
  }
}

function edit(file: string, change: (text: string) => string) {
  const before = readFileSync(file, "utf8");
  const after = change(before);
  if (after === before) throw new Error(`couldn't update ${file}: its layout changed; edit it by hand`);
  writeFileSync(file, after);
}

function addDependency(pkgFile: string, name: string) {
  const pkg = JSON.parse(readFileSync(pkgFile, "utf8")) as { dependencies: Record<string, string> };
  pkg.dependencies[name] = "workspace:*";
  pkg.dependencies = Object.fromEntries(Object.entries(pkg.dependencies).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);
}

export default function generator(plop: PlopTypes.NodePlopAPI): void {
  plop.setGenerator("module", {
    description: "A new EMPOWER module (package, migration, tests, route, registration)",
    prompts: [
      {
        type: "input",
        name: "key",
        message: "Module key (lowercase letters; also its Postgres schema), e.g. assets:",
        validate: (v: string) => /^[a-z]{2,20}$/.test(v) || "2–20 lowercase letters",
      },
      { type: "input", name: "name", message: "Name people see, e.g. Assets:", validate: (v: string) => v.trim().length > 0 || "required" },
      { type: "input", name: "description", message: "One sentence on what it does:", validate: (v: string) => v.trim().length > 0 || "required" },
      {
        type: "input",
        name: "entity",
        message: "Its first record type, singular (snake_case), e.g. asset:",
        validate: (v: string) => /^[a-z][a-z_]{1,30}$/.test(v) || "lowercase letters and underscores",
      },
      {
        type: "input",
        name: "entities",
        message: "Plural (also the table name):",
        default: (a: Answers) => `${a.entity}s`,
        validate: (v: string) => /^[a-z][a-z_]{1,30}$/.test(v) || "lowercase letters and underscores",
      },
    ],
    actions: [
      (raw) => {
        const a = raw as Answers;
        const root = plop.getDestBasePath();
        const templates = path.join(root, "turbo/generators/templates");
        const t = tokens(a);
        const moduleDir = path.join(root, "packages/modules", a.key);
        if (existsSync(moduleDir)) throw new Error(`packages/modules/${a.key} already exists`);

        const written: string[] = [];
        copyTree(path.join(templates, "module"), moduleDir, t, written);

        const ts = t.find(([k]) => k === "__timestamp__")![1];
        const migration = path.join(root, "supabase/migrations", `${ts}_${a.key}_core.sql`);
        write(migration, fill(readFileSync(path.join(templates, "migration.sql.tmpl"), "utf8"), t));
        const test = path.join(root, "supabase/tests/database", `50_${a.key}_tenancy.test.sql`);
        write(test, fill(readFileSync(path.join(templates, "tenancy.test.sql.tmpl"), "utf8"), t));
        const route = path.join(root, "apps/web/app/[org]", a.key, "page.tsx");
        write(route, fill(readFileSync(path.join(templates, "route.tsx.tmpl"), "utf8"), t));
        // Each section has its own boundary below the shared [org] layout, so client navigations stream.
        write(path.join(path.dirname(route), "loading.tsx"), 'export { default } from "@/app/[org]/loading";\n');

        // Registration: registry, app dependencies, exposed schema.
        edit(path.join(root, "packages/registry/src/index.ts"), (s) =>
          s
            .replace(/(import \{ createRegistry \} from "@emlynk\/module-kit";\n)/, `$1import { ${a.key}Manifest } from "@emlynk/${a.key}/manifest";\n`)
            .replace(/(\n\]\);\s*)$/, `\n  ${a.key}Manifest,$1`),
        );
        addDependency(path.join(root, "packages/registry/package.json"), `@emlynk/${a.key}`);
        addDependency(path.join(root, "apps/web/package.json"), `@emlynk/${a.key}`);
        edit(path.join(root, "supabase/config.jsonc"), (s) => s.replace(/("schemas": \[[^\]]*?)(\])/, `$1, "${a.key}"$2`));

        return [
          `Created ${written.length + 4} files and registered @emlynk/${a.key}.`,
          "Next:",
          "  pnpm install",
          "  pnpm catalogue:sync      # permissions → auth types + seed",
          "  pnpm exec supabase stop && pnpm exec supabase start --ignore-health-check",
          "                           # config.jsonc exposes a schema that doesn't exist yet; the API is unhealthy until…",
          "  pnpm db:reset            # …the migration creates it (reset restarts the API)",
          "  pnpm db:types            # typed queries for the new schema",
          "  pnpm check               # lint, boundaries, typecheck, tests",
          "  pnpm db:test",
          "Then switch it on for an org in the console.",
        ].join("\n");
      },
    ],
  });
}
