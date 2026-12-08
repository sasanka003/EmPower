# Local setup

This guide takes you from a fresh machine to EMPOWER running locally: the staff app, the setup console, and a local Supabase stack with seeded test data. It takes about 15 minutes, most of it the first Docker download.

**Related:**
- [Architecture](architecture.md)
- [Deploying to Vercel](deployment.md)
- [Adding a module](adding-a-module.md)

---

## What you'll have running

```mermaid
flowchart LR
    you(["You, in a browser"])
    subgraph node["Node.js on your machine"]
        web["Staff app<br/>app.localhost:3000"]
        con["Console<br/>console.localhost:3001"]
    end
    subgraph docker["Docker: local Supabase"]
        api["API gateway :55421"]
        db[("Postgres :55422")]
        studio["Studio :55423"]
        mail["Mailpit :55424<br/>SMTP :55425"]
    end
    you --> web
    you --> con
    you --> studio
    you --> mail
    web --> api
    con --> api
    api --> db
    web -- "app email" --> mail
    api -- "auth email" --> mail
```

---

## 1. Prerequisites

| Tool | Version | Notes |
|---|---|---|
| **Node.js** | 24 (see `.nvmrc`) | `nvm use`, or install from nodejs.org. `engines` allows 22+, but CI and Vercel use 24. |
| **pnpm** | 10.26.1 (pinned in `packageManager`) | Run `corepack enable` once and the right version is used automatically. |
| **Docker** | Docker Desktop (Windows/macOS) or Docker Engine (Linux) | Must be running before `pnpm db:start`. On Windows use the WSL 2 backend. |
| **Git** | any recent | |
| **Disk** | about 6 GB free | For the Supabase images. On Windows, check the drive that holds Docker's disk image. |

You **don't** need the Supabase CLI installed globally. It is a dev dependency, so use `pnpm exec supabase …`.

**Browsers:** use Chrome, Edge or Firefox. They resolve `*.localhost` (such as `app.localhost`) to your machine with no hosts-file changes.

---

## 2. Install dependencies

```sh
git clone <repo-url> EmPower
cd EmPower
corepack enable
pnpm install
```

`pnpm install` also downloads the Supabase CLI binary. That download is allowed by `onlyBuiltDependencies` in `pnpm-workspace.yaml`.

---

## 3. Start Supabase

```sh
pnpm db:start
```

The first run pulls the Supabase images, which takes a few minutes. Then it:
1. starts Postgres 17, Auth, the Data API, Storage, Studio and Mailpit on ports **554xx**;
2. applies every migration in `supabase/migrations/`;
3. runs the seeds in `supabase/seed/`:
   - `00_catalogue.sql`, the modules and permissions generated from the manifests;
   - `10_dev.sql`, the test accounts and two organizations (local only).

When it finishes, print the connection details:

```sh
pnpm exec supabase status
```

You need two values from it, **Publishable key** and **Secret key**. To print them as `KEY=value` lines, run `pnpm exec supabase status -o env` and copy `PUBLISHABLE_KEY` and `SECRET_KEY`.

### Local ports

| Port | Service | URL |
|---|---|---|
| 55421 | API gateway (Data API, Auth, Storage) | http://127.0.0.1:55421 |
| 55422 | Postgres | `postgresql://postgres:postgres@127.0.0.1:55422/postgres` |
| 55423 | Studio (tables, SQL editor) | http://127.0.0.1:55423 |
| 55424 | Mailpit inbox | http://127.0.0.1:55424 |
| 55425 | Mailpit SMTP (the apps send here) | — |
| 55420 | Shadow DB (used by `db diff`) | — |
| 55427 | Analytics | — |
| 3000 | Staff app | http://app.localhost:3000 |
| 3001 | Console | http://console.localhost:3001 |

The 554xx range is deliberate, so it doesn't collide with another Supabase project on the default 543xx ports.

---

## 4. Environment files

Each app reads its own `.env.local`. These files are gitignored, so never commit them.

```sh
cp apps/web/.env.example apps/web/.env.local
cp apps/console/.env.example apps/console/.env.local
```

Then fill them in.

### `apps/web/.env.local`

| Variable | Local value | What it's for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:55421` | Supabase API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY` from `supabase status` | Browser and session clients (RLS applies) |
| `SUPABASE_SECRET_KEY` | `SECRET_KEY` from `supabase status` | Service role: worker, invites. Server only. |
| `APP_URL` | `http://app.localhost:3000` | Links in emails (invites, resets) |
| `JOBS_SECRET` | `local-dev-jobs-secret` | Bearer token for `POST /api/jobs/run` |
| `PORTAL_HOST_SUFFIX` | `careers.localhost` | Candidate portal at `<org>.careers.localhost:3000`. A port here is ignored, so `careers.localhost:3000` works too. |
| `PORTAL_DOMAINS` | *(empty)* | Custom portal domains, e.g. `candidate.emlynk.com=emlynk` |
| `SMTP_HOST` | `127.0.0.1` | Mailpit |
| `SMTP_PORT` | `55425` | Mailpit SMTP |
| `SMTP_USER`, `SMTP_PASSWORD` | *(empty)* | Mailpit needs no login |
| `EMAIL_FROM` | `EMPOWER <no-reply@emlynk.com>` | Sender for app email |

### `apps/console/.env.local`

| Variable | Local value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:55421` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY` from `supabase status` |
| `SUPABASE_SECRET_KEY` | `SECRET_KEY` from `supabase status` |
| `APP_URL` | `http://app.localhost:3000` (Owner invites link to the staff app) |

The local keys stay the same across restarts and resets of the same stack, so you fill these files in once.

---

## 5. Run the apps

Use two terminals:

```sh
pnpm dev            # staff app  → http://app.localhost:3000
pnpm dev:console    # console    → http://console.localhost:3001
```

### Seeded accounts

The password for all three is `empower-dev-pass`.

| Email | Who | Where |
|---|---|---|
| `ops@empower.local` | Platform operator | Console |
| `owner@emlynk.local` | Owner of EMLYNK | Staff app → `/emlynk` |
| `owner@acme.local` | Owner of Acme, a second tenant for checking isolation | Staff app → `/acme` |

There are two tenants on purpose: if anything from one organization shows up in the other, that's a bug.

---

## 6. A five-minute tour

1. **Staff app.** Sign in at http://app.localhost:3000 as `owner@emlynk.local`. You land in `/emlynk` with Home, Team, Roles, Audit log, Notifications and Settings.
2. **Isolation.** Sign out, sign in as `owner@acme.local`, then open http://app.localhost:3000/emlynk/team. You should see "not found" and none of EMLYNK's data.
3. **Console.** Sign in at http://console.localhost:3001 as `ops@empower.local`. Open an organization, then switch a module off and on, or suspend it.
4. **Invite flow:**
   1. In the staff app, as an Owner, open **Team** and invite `someone@example.test`.
   2. Open Mailpit at http://127.0.0.1:55424 and click the link in the invite.
   3. Set a password. You land in the organization.
5. **Password reset.** Use **Forgot password** on the login page. The email arrives in Mailpit.
6. **Candidate portal.** Open http://emlynk.careers.localhost:3000. It's a placeholder in Phase 0, but it shows the host-based routing working.

---

## 7. Everyday commands

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm dev:console` | Run the staff app / console with hot reload |
| `pnpm check` | Lint (with module boundaries) → module checks → typecheck → unit tests. Run before every push. |
| `pnpm db:test` | pgTAP: tenant isolation, guard triggers, meta-tests (RLS on, foreign keys indexed) |
| `pnpm e2e` | Playwright smoke tests in a real browser (e.g. staff invite → candidate activates → signs in). Needs Supabase running; starts `pnpm dev` if it isn't. First time: `pnpm --filter @emlynk/e2e exec playwright install chromium`. |
| `pnpm db:reset` | Rebuild the local database from migrations + seed. **Wipes local data.** |
| `pnpm db:types` | Regenerate `packages/db/src/database.types.ts` after changing a migration |
| `pnpm catalogue:sync` | Regenerate permission types and the catalogue seed after changing a manifest |
| `pnpm gen:module` | Scaffold a new module ([adding-a-module.md](adding-a-module.md)) |
| `pnpm build` | Production build of both apps |
| `pnpm db:stop` | Stop Supabase. Data is kept for the next `db:start`. |

### Changing the database

1. Create a migration: `pnpm exec supabase migration new <module>_<what>`, then write the SQL.
2. Apply it with `pnpm db:reset`, which re-runs every migration and the seed.
3. Run `pnpm db:types` and commit the regenerated types. CI fails if they're stale.
4. Add or extend a pgTAP test in `supabase/tests/database/`, then run `pnpm db:test`.

Never edit a migration that has already been deployed. Write a new one.

### Changing a manifest

If you add or rename a permission, module or dependency, run `pnpm catalogue:sync` and then `pnpm db:reset`, so the local catalogue matches. CI runs `catalogue:sync --check`.

---

## 8. Background jobs

In production, pg_cron calls the worker every minute. Locally, the Vault secrets that tell cron where the app is aren't set, so **cron does nothing**, and queued work (such as notification emails) waits until you run the worker.

**Option A: run it by hand**, whenever you want queued work processed.

```sh
curl -X POST http://localhost:3000/api/jobs/run -H "Authorization: Bearer local-dev-jobs-secret"
```

**Option B: let cron call your local app.** Run this once in Studio's SQL editor (http://127.0.0.1:55423). Postgres runs inside Docker, so it reaches your machine through `host.docker.internal`:

```sql
select vault.create_secret('http://host.docker.internal:3000/api/jobs/run', 'jobs_worker_url');
select vault.create_secret('local-dev-jobs-secret', 'jobs_worker_secret');
```

`pnpm db:reset` clears these secrets, so run the statements again after a reset. To stop cron calling your app, delete them:

```sql
delete from vault.secrets where name in ('jobs_worker_url', 'jobs_worker_secret');
```

Queue depths show on the console's home page, and failed jobs go to `jobs.dead_letters`.

---

## 9. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `pnpm db:start` says Docker isn't running | Start Docker Desktop and wait until it says it's running. |
| `port is already allocated` on 554xx | Another stack is using the port. Run `pnpm exec supabase stop --all`, or stop the other project. |
| Port 3000 or 3001 is busy after you stopped the dev server (Windows) | A Node process outlived its terminal. Find it with `Get-NetTCPConnection -LocalPort 3000` and end it with `Stop-Process -Id <pid>`. |
| The Data API returns 503 right after you added a module schema | `config.jsonc` exposes a schema that doesn't exist yet. Run `pnpm exec supabase stop`, then `pnpm exec supabase start --ignore-health-check`, then `pnpm db:reset`. |
| Every page logs `used Date.now() before accessing uncached data` | Code built a Supabase client without `getDb()`. Use `getDb()` from `@emlynk/auth/next`, which calls `connection()` first. |
| Signed in, but `/emlynk` shows "not found" | You aren't an active member of that organization, or it is suspended. Check the membership in Studio, or use the seeded accounts. |
| No email in Mailpit | For app email (notifications), run the worker (section 8). For auth email, check that `SMTP_PORT=55425`. |
| An invite link says it expired | Links are single-use and expire after an hour. Send a new invite. |
| `catalogue:sync --check` fails in CI | You changed a manifest without regenerating. Run `pnpm catalogue:sync` and commit. |
| CI fails on `git diff` for `database.types.ts` | Run `pnpm db:types` and commit. |
| Docker is running out of disk | Run `docker system prune` to remove unused images. Make sure Docker's disk image is on a drive with space. |

### Start completely fresh

```sh
pnpm exec supabase stop --no-backup   # deletes the local database volume
pnpm db:start
```
