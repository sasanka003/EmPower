# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this is

EMPOWER is multi-tenant hiring and HR software (a SaaS by EMLYNK). It is a rebuild of the single-company app in the sibling repo `../emlynk-talent`.

**Goals:**
- Organizations are tenants, and EMLYNK is the first.
- One shared auth package serves every app and module.
- Feature modules can be switched on per organization.
- Organizations are created in a separate setup console.
- The structure is ready for an Expo mobile app in Phase 4.

The old repo is a read-only reference. Don't change or build it. Only reusable configuration is carried over, as a starter kit (ADR 0006).

**Stack:**
- pnpm 10 + Turborepo monorepo, Node 24 (`.nvmrc`).
- Next.js 16.4 (Cache Components, `proxy.ts`), React 19.3.
- TypeScript 5.9, zod 4, Tailwind v4 with shadcn (`@emlynk/ui`).
- Supabase: Postgres, Auth, Storage, pgmq, pg_cron.
- Tests: vitest, pgTAP, Playwright.
- Hosting: Vercel.

Internal packages ship TypeScript source with no build step.

## Status and roadmap

[docs/PHASES.md](docs/PHASES.md) is the source of truth for the roadmap and the status of each item. Update it whenever an item changes state.

- **Phase 0** (foundations) is done and committed on `main`.
- **Phase 1** is in progress on branch `phase-1`, uncommitted:
  - done: files, talent with the candidate portal, the assessment builder, the taking flow, finalization jobs, scoring (automatic, Gemini, staff review) and markdown for candidates;
  - starter kits (store, load, apply, per-module import) done; the legacy export is written but not yet run against the old database;
  - the exit criterion passes except the Gemini step, blocked by the API key's quota.
- **Phase 2** (hiring, interviews, mailbox) starts once Phase 1's exit criterion passes.

## Commands

```sh
pnpm install
pnpm db:start          # local Supabase on ports 554xx (needs Docker); applies migrations and seed
pnpm dev               # staff app on http://app.localhost:3000
pnpm dev:console       # console on http://console.localhost:3001
pnpm check             # lint, check:modules, typecheck, unit tests
pnpm build             # production build of both apps
pnpm db:reset          # rebuild the local database (wipes data)
pnpm db:test           # pgTAP
pnpm db:types          # after a migration
pnpm catalogue:sync    # after changing a manifest, then pnpm db:reset
pnpm gen:module        # scaffold a module
pnpm e2e               # Playwright; needs Supabase running, reuses running dev servers (staff and console)
pnpm kit:load <folder> # load a starter kit (kit.json + files/) into the local database
pnpm --filter @emlynk/export-legacy export   # old system → starter kit; needs tooling/export-legacy/.env
```

One package or one test:

```sh
pnpm --filter @emlynk/talent typecheck
pnpm --filter @emlynk/talent exec vitest run test/domain.test.ts -t "part of the test name"
pnpm exec supabase test db supabase/tests/database/50_talent_tenancy.test.sql
pnpm e2e tests/talent-portal.spec.ts
```

CI also runs `pnpm catalogue:sync --check` and fails if `database.types.ts` is stale; `pnpm check` covers neither. Playwright is not in CI.

Each app needs its own `.env.local` (copy `.env.example`; keys come from `pnpm exec supabase status`). Seeded logins use the password `empower-dev-pass`: `ops@empower.local` (console), `owner@emlynk.local` and `owner@acme.local` (two tenants, to check isolation). Only EMLYNK has `talent` and `assessments` switched on. Mail lands in Mailpit at http://127.0.0.1:55424.

Cron does not call the worker locally, so queued jobs wait until you run it (`curl.exe` in PowerShell):

```sh
curl -X POST http://localhost:3000/api/jobs/run -H "Authorization: Bearer local-dev-jobs-secret"
```

## Folder structure

```
apps/web/            staff app (/[org]/...) and candidate portal (/c/[org]/..., reached by host)
  app/[org]/<section>/   one-line route files into a module's web/, each with its own loading.tsx
  app/api/jobs/run/      the background worker endpoint (pg_cron calls it every minute)
  proxy.ts               host -> surface routing and session refresh; no DB
apps/console/        setup console for platform operators
packages/
  core/              AppError, results, hosts, validation (emailSchema...), pagination, logger
  db/                Supabase client factories; database.types.ts (generated)
  auth/              shared auth: AuthContext, guards, defineAction, proxy session; generated.ts
  module-kit/        defineModule, manifest types and checks
  registry/          the list of installed modules (nav, jobs, events come from here)
  jobs/              pgmq client and worker runtime
  email/             SMTP transport and branded layout
  ui/                EMLYNK design system: shadcn components, shells, forms, upload helper
  config/            shared tsconfig, eslint and vitest config
  modules/<key>/     one package per module: platform, identity, notify, files (kernel), talent, assessments
supabase/
  migrations/        <timestamp>_<module>_<what>.sql
  tests/database/    pgTAP: 00_meta (RLS on, FKs indexed...) and one tenancy test per module
  seed/              00_catalogue.sql (generated), 10_dev.sql (two orgs and dev logins)
tooling/
  scripts/           catalogue-sync, check-modules, db-types
  e2e/               Playwright (@emlynk/e2e)
turbo/generators/    the module scaffold behind pnpm gen:module
docs/                architecture, setup, deployment, adding a module, ADRs, PHASES.md
```

Inside a module: `src/manifest.ts`, `src/index.ts` (public contract), `src/domain/` (pure logic and zod schemas), `src/server/queries.ts` (reads), `src/server/services.ts` (use cases), `src/server/system/` (service role), `src/server/handlers/` (jobs and events), `src/web/` (pages, components, `actions.ts`), `test/`.

## Architecture

**Layers.** Imports point downwards: apps → `@emlynk/registry` → modules → kernel packages (`auth`, `ui`, `jobs`, `email`, `module-kit`, `db`, `core`).

**Modules.** Each owns one Postgres schema named after its key and describes itself in `src/manifest.ts`. The permission catalogue, `PermissionKey`/`ModuleKey` types, navigation, job queues and event subscriptions are all derived from the manifests. `platform`, `identity`, `notify` and `files` are kernel (always on); `talent` and `assessments` are optional, switched on per organization.

A module exports only `.`, `./manifest`, `./domain` (pure, no Node or Next), `./web` and `./system`. Other modules import its root or `/domain`, and only if both the manifest's `dependsOn` and `package.json` list it. Service-role code lives in `server/system/` and `server/handlers/`, which may also import the kernel's `/system` entries (`files`, `platform`, `identity`, `notify`). Module names are hardcoded in `MODULES` in `eslint.config.mjs`; the generator does not update it, so add any new key that is missing.

**Staff requests.** The organization comes from the path (`/[org]/...`), never from a token claim. Route files in `apps/web` are one-liners into a module's `web/`. Reads go page guard → `server/queries.ts`; writes go `defineAction` → zod → `server/services.ts`, which returns `mutation(data, tags)`. Effective permissions are the role's permissions intersected with the enabled modules, so turning a module off removes it from navigation, services and RLS together.

**Candidate portal.** The organization comes from the host: `proxy.ts` rewrites `<org>.<PORTAL_HOST_SUFFIX>` or a `PORTAL_DOMAINS` entry to `/c/<org>/...`, and `/c/` is a 404 on other hosts. Candidates are not organization members, so staff helpers (`getAuthContext`, the page guards, `defineAction`) don't apply. Use `requirePortalCandidate` in pages and `getPortalCandidateForAction` in actions, both from `@emlynk/talent`; reads go through the candidate's own RLS-bound client. Portal links are host-relative, and the portal menu comes from manifest nav items with `surface: "portal"`.

**Files.** One private bucket, accessed only through `@emlynk/files/system`, which checks no permissions: authorize first, and check that the files a record points at belong to it (see `ownsFiles` in assessments). Browser uploads are two steps (`createUpload` returns a signed URL, then `confirmUpload` verifies size and magic bytes); the browser side is `putFile` from `@emlynk/ui/lib/upload`. Serve files uploaded by outsiders with `signedUrl(..., { download: true })`.

**Jobs and events.** pgmq queues drained by `apps/web/app/api/jobs/run`. Use a direct import when the caller needs the result now, and an event (`publishEvent`) for side effects. Delivery is at least once, so handlers must be idempotent.

## Conventions seen in the code

- **Services:** `(ctx, input) => mutation(data, tags)`. They call `requirePermission` themselves and write to the audit log (`<module>.<past_tense>`). Database errors go through `packages/auth/src/db-errors.ts`:
  - `23505` → conflict;
  - `P0002` → not found;
  - `40001` → "changed at the same time".
- **Actions:** `web/actions.ts` exports `defineAction(schema, fn)` wrappers. Clients use `useActionForm` / `useAction` and `toast` from `@emlynk/ui/forms`.
- **Concurrent edits:** a `revision` column is checked on update, and zero rows updated means a conflict. Published content is an immutable snapshot (for example `assessments.versions`).
- **SQL:**
  - one migration per module change; every table has `organization_id` first, RLS through `private.orgs_where('<perm>')`, and an index on every FK;
  - invariants that span several tables go in one function, `security invoker` unless it must be `private`;
  - every migration gets a pgTAP test.
- **Validation:** zod 4 runs checks in order, so normalize before validating (`z.string().trim().toLowerCase().pipe(z.email())`).
- **Pages:**
  - every staff section has its own `loading.tsx` re-exporting `@/app/[org]/loading` (the generator writes it);
  - call `await connection()` before `new Date()` in a request-time render;
  - Next keeps visited pages mounted but hidden, so form ids come from `useId()`, and Playwright locators filter to visible elements.
- **Tailwind:** `@source` in `apps/web/app/globals.css` points at whole folders (a `*` in the middle of a path matches nothing). Never write `*/` inside a CSS comment.
- **Tests:**
  - unit tests sit next to `domain/` in `test/`;
  - pgTAP files are numbered by module (`50_talent`, `60_assessments`);
  - Playwright helpers are in `tooling/e2e/tests/support.ts` (`staffSignIn`, `runJobs`, `latestEmail`).
- **Copy and design:** follow the design section of AGENTS.md.

## Working on Windows

- `curl` doesn't resolve `*.localhost`, so use `--resolve app.localhost:3000:127.0.0.1`. Browsers resolve it on their own.
- Stopping `pnpm dev` from a tool can leave `next dev` running on :3000. Find its PID with `Get-NetTCPConnection -LocalPort 3000` and stop it.
- ESLint also lints untracked folders that git ignores. A third-party `.github/modernize/` folder makes `pnpm lint` fail locally, but not in CI.

## Further reading

[docs/architecture.md](docs/architecture.md) describes Phase 0, so for `files`, `talent`, `assessments`, the portal and the Playwright tests, trust the code over it. [docs/local-setup.md](docs/local-setup.md) has troubleshooting, [docs/deployment.md](docs/deployment.md) covers CI/CD, and [docs/adr/](docs/adr/README.md) records why things are the way they are.
