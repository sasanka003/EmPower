# Adding a module

## 1. Scaffold it

```sh
pnpm gen:module
```

It asks for:
- a key, which is also its Postgres schema (e.g. `assets`);
- a name;
- a one-line description;
- its first record type, singular and plural (e.g. `asset` / `assets`).

It writes a module that works end to end:

| File | What it is |
|---|---|
| `packages/modules/<key>/` | Manifest with view and manage permissions, a nav item, domain and a unit test, queries, a service, a list page with a create form |
| `supabase/migrations/<ts>_<key>_core.sql` | Schema, grants, the first table, indexes led by `organization_id`, RLS policies |
| `supabase/tests/database/50_<key>_tenancy.test.sql` | pgTAP: org A can't see or write org B's rows; switching the module off hides them |
| `apps/web/app/[org]/<key>/page.tsx` | The thin route that mounts the module's page |

It also registers the module:
- in `packages/registry`;
- as a dependency of `apps/web`;
- as an exposed schema in `supabase/config.jsonc`.

## 2. Wire it up

```sh
pnpm install
pnpm catalogue:sync            # permission keys → @emlynk/auth types and the catalogue seed
pnpm exec supabase stop && pnpm exec supabase start --ignore-health-check
pnpm db:reset                  # applies the migration; the API is healthy again after this
pnpm db:types
pnpm check && pnpm db:test
```

Supabase starts with `--ignore-health-check` because the API refuses to start while `config.jsonc` exposes a schema that doesn't exist yet. The reset creates it.

## 3. Switch it on

In the console, open the organization and switch the module on. People whose role holds its permissions see it in the sidebar; Owners and Admins get it automatically (they hold `*`).

## 4. Build it out

Keep the layout:

- **Rules** go in `domain/`, as pure functions with unit tests.
- **Reads** go in `server/queries.ts`. List the columns you need, filter by `ctx.org.id`, and paginate with `pageFromSearch`, `decodeCursor` and `toPage`.
- **Writes** go in `server/services.ts`. Each one:
  - checks its permission first (`requirePermission`);
  - records what it did with `audit()`;
  - returns `mutation(data, [orgTag(...)])`.
- **Multi-table invariants** go in a SQL function in a migration, so they run in one transaction. Call it with `ctx.db.schema("<key>").rpc(...)`.
- **Service-role code** (token links, workers, cached reference data) goes in `server/system/`, and only there.
- **Pages** go in `web/`; the route in `apps/web` stays a one-liner. Every list has an `EmptyState`, every route a skeleton (the `[org]` segment's `loading.tsx` covers simple pages).
- **New tables** follow the migration template:
  - `organization_id` first in every index;
  - an index on every foreign key (the meta-test fails otherwise);
  - RLS on, with policies through `private.orgs_where('<permission>')`.

### Reacting to other modules

Declare the dependency in the manifest (`dependsOn`) **and** in `package.json`, then:

- **To call another module,** import from its package root (`@emlynk/<other>`), never from its files. Lint and `check:modules` enforce this.
- **To react to something that happened elsewhere,** subscribe in the manifest:

  ```ts
  subscribes: [{ event: "hiring.candidate_hired", handler: () => import("./server/handlers/on-hired") }],
  ```

  Handlers run in the worker with the service role. Delivery is at least once, so make them idempotent.
- **To publish an event,** add it to `emits` and call `publishEvent(db, { type, orgId, payload })` from `@emlynk/jobs`. From SQL, use `private.publish_event(...)` in the same transaction as the change.

### Background work

Add a queue to the manifest's `jobs` (`<key>_<name>`, created in your migration with `select pgmq.create('<key>_<name>')`) and a handler with a default export. Enqueue from system code with `enqueue(service, queue, payload)`.

A job that can take long (an AI call, a big import) sets `timeoutMs` on its queue. The worker only claims it when it can finish before the run ends, and passes the deadline as `job.deadline`. The default is 10 s.

### Starter kits

If the module has reusable configuration, give it a section in starter kits (ADR 0006). Subscribe to `platform.starter_kit_applied` and wrap the import in `runKitImport(event, "<key>", async ({ section, files, kit }) => summary)` from `@emlynk/platform/system`. Validate the section with a zod schema in `domain/`, and skip what's already there so that applying the kit again is safe. To copy a kit file into the organization, use `storeKitFile` from `@emlynk/files/system`. A long import can throw `KitImportIncomplete` once it has made progress, and it carries on in a new delivery.

## 5. Ship it

Merge as usual. The deploy pipeline creates the schema and syncs the permissions, and the module stays off for every organization. Then add the schema to the exposed schemas in Supabase and switch the module on in the console. The steps are in [deployment.md](deployment.md#94-shipping-a-new-module).

## Checklist before merging

- [ ] `pnpm check` and `pnpm db:test` pass
- [ ] Every new permission has a label and description people understand (they appear in the role editor)
- [ ] Every list is paginated; no `select('*')`
- [ ] Tenancy test covers each new table
- [ ] Empty, loading, pending and error states exist and read well at 390px
