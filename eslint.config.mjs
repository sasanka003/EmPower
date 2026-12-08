import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const MODULES = "(platform|identity|notify|talent|assessments|hiring|interviews|mailbox|documents|people|onboarding|leave|payroll|files)";

/** The service-role client bypasses RLS: only system code may hold it. */
const serviceClient = {
  name: "@emlynk/db/service",
  message: "The service-role client bypasses RLS. Use ctx.db, or move this code under server/system/.",
};

const packageFiles = {
  regex: `^@emlynk/${MODULES}/(src|server)(/|$)`,
  message: "Import a module through its package exports (index, domain, web, system, manifest), never its files.",
};

/**
 * Modules' own system code may call the kernel's system APIs (storage, link
 * tokens, email, accounts); anything else only through index.ts (or /domain).
 */
const moduleInternalsExceptKernelSystem = {
  regex: `^@emlynk/(?!(files|platform|identity|notify)/system$)${MODULES}/(web|system|src|server)(/|$)`,
  message: "System code may use kernel system APIs (@emlynk/{files,platform,identity,notify}/system); other modules only through their index.ts (or /domain).",
};

const moduleInternals = {
  regex: `^@emlynk/${MODULES}/(web|system|src|server)(/|$)`,
  message: "Modules talk through each other's index.ts (or /domain). Web pages and system code stay private to their module.",
};

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores(["**/.next/**", "**/out/**", "**/build/**", "**/next-env.d.ts", "**/.turbo/**", "**/database.types.ts", "**/generated.ts"]),

  {
    settings: { next: { rootDir: ["apps/web/", "apps/console/"] } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },

  // Everywhere: no service-role client, and no reaching into a module's internals.
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [serviceClient],
          patterns: [packageFiles],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.property.name='select'][arguments.0.value='*']",
          message: "List the columns you need: select('*') leaks new columns and defeats index-only scans.",
        },
      ],
    },
  },

  // Inside a module: other modules only through their public contract (or pure domain).
  {
    files: ["packages/modules/*/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [serviceClient],
          patterns: [moduleInternals],
        },
      ],
    },
  },

  // The places allowed to hold the service-role client (boundaries still apply).
  {
    files: ["packages/modules/*/src/server/system/**", "packages/modules/*/src/server/handlers/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [moduleInternalsExceptKernelSystem] }] },
  },
  {
    files: ["apps/web/app/api/jobs/**", "apps/console/**", "tooling/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [packageFiles] }] },
  },
]);
