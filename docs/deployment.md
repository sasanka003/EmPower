# Deploying to Vercel with CI

This guide puts EMPOWER into production:
- **The two apps** (staff app and console) on **Vercel**;
- **The database, auth and background jobs** on a hosted **Supabase** project;
- **Releases** driven by **GitHub Actions**: every pull request is checked, and every merge to `main` is tested, migrated and deployed.

Do it once, top to bottom. Most steps are one-time setup. After that, shipping is "merge the pull request".

**Related:**
- [Local setup](local-setup.md)
- [Architecture](architecture.md)
- [Adding a module](adding-a-module.md)

> **Status:** the workflow files (`.github/workflows/ci.yml`, `.github/workflows/deploy.yml`) are in the repo. The CI steps have run locally, but the pipeline hasn't run on GitHub or Vercel yet. Expect to adjust small details on the first run.

---

## Contents

1. [How it fits together](#1-how-it-fits-together)
2. [Before you start](#2-before-you-start)
3. [Create the Supabase project](#3-create-the-supabase-project)
4. [Create the Vercel projects](#4-create-the-vercel-projects)
5. [Configure GitHub](#5-configure-github)
6. [First deployment](#6-first-deployment)
7. [One-time setup after the first deployment](#7-one-time-setup-after-the-first-deployment)
8. [Check it works](#8-check-it-works)
9. [Day to day: shipping changes](#9-day-to-day-shipping-changes)
10. [Rolling back](#10-rolling-back)
11. [Optional: a staging environment](#11-optional-a-staging-environment)
12. [Troubleshooting](#12-troubleshooting)
13. [Reference: every setting in one place](#13-reference-every-setting-in-one-place)

---

## 1. How it fits together

```mermaid
flowchart LR
    dev(["Developer"]) -- "pull request" --> ci["ci.yml<br/>lint, boundaries, types,<br/>unit tests, pgTAP, build"]
    ci -- "green + review" --> merge["Merge to main"]
    merge --> deploy
    subgraph deploy["deploy.yml"]
        d1["CI again, on the<br/>merged code"] --> d2["Migrate<br/>supabase db push"] --> d3["Catalogue push<br/>modules + permissions"] --> d4["Vercel build + deploy<br/>web and console"] --> d5["Smoke test"]
    end
    d2 --> supa[("Supabase<br/>production")]
    d3 --> supa
    d4 --> vercel["Vercel<br/>production"]
```

**Why GitHub Actions deploys, not Vercel's Git integration.** Vercel's Git integration builds as soon as you push, and it doesn't know about the database. Here, Actions controls the order:

1. **Tests pass first.** Nothing deploys if CI fails.
2. **The database is migrated** before the new code goes live.
3. **The permission catalogue is synced** from the module manifests.
4. **Both apps deploy** from the same commit.

So Vercel's automatic Git deployments stay **off**, and Actions deploys with the Vercel CLI.

### What runs where

| Piece | Runs on | Deployed by |
|---|---|---|
| Staff app + candidate portal + background worker (`apps/web`) | Vercel project `empower-web` | `deploy.yml` → Vercel CLI |
| Setup console (`apps/console`) | Vercel project `empower-console` | `deploy.yml` → Vercel CLI |
| Schema, RLS, functions (`supabase/migrations`) | Supabase Postgres | `deploy.yml` → `supabase db push` |
| Module + permission catalogue | Supabase Postgres | `deploy.yml` → `pnpm catalogue:sync --push` |
| Auth settings, email templates, Data API schemas, Vault secrets | Supabase | **You, once**, in the dashboard (sections 3 and 7) |

---

## 2. Before you start

### Accounts and plans

| Service | Plan | Why |
|---|---|---|
| **GitHub** | Any | Hosts the repo and runs Actions |
| **Vercel** | **Pro** | Hobby doesn't allow commercial use, and EMPOWER is sold to companies |
| **Supabase** | **Pro** recommended | Free projects pause after a week of inactivity and have no daily backups |
| **SMTP provider** | Any (Resend, Postmark, SES, Zoho, …) | Supabase's built-in email is only for testing: a few messages an hour, and only to your team's addresses |

### Choose your hostnames

This guide uses `empower.example.com`. Replace it with your domain everywhere.

| Hostname | Points to | Needed |
|---|---|---|
| `app.empower.example.com` | Vercel `empower-web` | Yes |
| `console.empower.example.com` | Vercel `empower-console` | Yes |
| `*.careers.empower.example.com` | Vercel `empower-web` | When the candidate portal ships (Phase 1). Wildcards need the domain on Vercel's nameservers. |
| `candidate.emlynk.com` | Vercel `empower-web` | Optional. A custom portal domain for one org, listed in `PORTAL_DOMAINS`. |

### Tools on your machine

- **Node 24, pnpm and the repo:** see [local-setup.md](local-setup.md).
- **The Vercel CLI**, for creating projects: `npm i -g vercel`, then `vercel login`.

### Make two secrets now

```sh
# JOBS_SECRET: shared by Vercel and Supabase Vault
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Keep it in your password manager. You'll paste it in two places.

---

## 3. Create the Supabase project

### 3.1 Create it

In the Supabase dashboard, choose **New project**:

- **Name:** `empower-production`.
- **Database password:** generate a strong one and store it. You need it for the connection string.
- **Region:** close to your users, for example **Mumbai** or **Singapore** for Sri Lanka. You will put Vercel's functions in the same region (section 4.3).

The project uses Postgres 17, matching `db.major_version` in `supabase/config.jsonc`.

### 3.2 Collect these values

| Value | Where in the dashboard | Used as |
|---|---|---|
| Project URL | **Project Settings → Data API** (`https://<ref>.supabase.co`) | `NEXT_PUBLIC_SUPABASE_URL` (Vercel), `SUPABASE_URL` (GitHub) |
| Publishable key | **Project Settings → API Keys** (`sb_publishable_…`) | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| Secret key | **Project Settings → API Keys** → create a secret key (`sb_secret_…`) | `SUPABASE_SECRET_KEY` |
| Session pooler connection string | **Connect** button → **Session pooler** | `SUPABASE_DB_URL` (GitHub only) |

> **Use the session pooler string, not the direct connection.** The direct connection (`db.<ref>.supabase.co`) is IPv6-only, and GitHub's runners only have IPv4. The pooler string looks like `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`. URL-encode the password if it contains symbols.

### 3.3 Expose the module schemas

**Project Settings → Data API → Exposed schemas.** Add:

```
platform, identity, notify, jobs
```

This matches `api.schemas` in `supabase/config.jsonc`. Every new module adds its own schema here (section 9.4).

You can save this list before the schemas exist. The first deployment creates them.

### 3.4 Auth settings

**Authentication → URL Configuration:**

| Setting | Value |
|---|---|
| Site URL | `https://app.empower.example.com` |
| Redirect URLs | `https://app.empower.example.com/**` and `https://console.empower.example.com/**`. With the candidate portal, also `https://*.careers.empower.example.com/**` and each custom portal domain (`https://candidate.emlynk.com/**`). |

**Authentication → Sign In / Providers:**

| Setting | Value | Why |
|---|---|---|
| Allow new users to sign up | **Off** | Accounts are created only by invitation |
| Email provider | On | |
| Confirm email | Off | Invited users confirm by setting a password |
| Minimum password length | **10** | Matches the app's own check |

### 3.5 Auth email templates

**Authentication → Emails → Templates.** Paste the HTML from the repo, and set the subjects:

| Template | Subject | Body |
|---|---|---|
| **Invite user** | `You're invited to EMPOWER` | contents of `supabase/templates/invite.html` |
| **Reset password** | `Reset your EMPOWER password` | contents of `supabase/templates/recovery.html` |

Both link to `{{ .RedirectTo }}/auth/confirm?token_hash={{ .TokenHash }}&type=…`. That is how links work in any browser. If you keep Supabase's default templates instead, the links won't work.

### 3.6 SMTP for auth email

**Authentication → Emails → SMTP Settings → Enable custom SMTP.** Use the same provider as the app's own email (section 4.2):

| Setting | Example |
|---|---|
| Sender email | `no-reply@emlynk.com` (a domain verified with your provider) |
| Sender name | `EMPOWER` |
| Host, port, username, password | From your provider |

Then, under **Authentication → Rate Limits**, raise the email limit to something sensible, for example 100 an hour.

### 3.7 Asymmetric JWT signing keys

**Project Settings → JWT Keys → migrate to asymmetric (ECC P-256) signing keys,** then rotate to the new key. With asymmetric keys, the apps verify sessions locally (`getClaims()`) instead of asking Auth on every request. That is part of the "one auth query per request" design.

Do this before go-live. Sessions signed with the old key keep working until they expire.

### 3.8 Don't run migrations by hand

The deployment pipeline applies `supabase/migrations/` (section 6). The dev seed (`supabase/seed/10_dev.sql`, with its test accounts) is **never** applied to production: `db push` doesn't run seeds.

---

## 4. Create the Vercel projects

Create **two projects from one repository**. Each project builds one app.

### 4.1 Create and link them

Create the projects with the CLI, so Vercel's Git integration stays disconnected. From the repo root:

```sh
vercel login
vercel project add empower-web
vercel project add empower-console
```

Then in the Vercel dashboard, open each project's **Settings**:

| Setting | `empower-web` | `empower-console` |
|---|---|---|
| **General → Framework Preset** | Next.js | Next.js |
| **General → Root Directory** | `apps/web` | `apps/console` |
| **General → Include files outside the Root Directory** | On (default) | On (default) |
| **General → Build / Install Command** | Default | Default |
| **General → Node.js Version** | 24.x | 24.x |
| **Git** | Not connected | Not connected |

Copy the **Project ID** of each one (**Settings → General**), and your **Team ID** (team **Settings → General**). GitHub needs all three.

> **Already imported the repo through the dashboard?** Then the Git integration is connected, and every push would also deploy outside the pipeline. Disconnect it under **Settings → Git**. Alternatively, add `apps/web/vercel.json` and `apps/console/vercel.json` containing `{ "git": { "deploymentEnabled": false } }`.

### 4.2 Environment variables

**Settings → Environment Variables.** Add these for the **Production** environment. Add them for **Preview** as well only if you set up staging (section 11), with staging values.

**`empower-web`:**

| Variable | Production value | Sensitive |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` | |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` | ✅ |
| `APP_URL` | `https://app.empower.example.com` | |
| `JOBS_SECRET` | the secret from section 2 | ✅ |
| `PORTAL_HOST_SUFFIX` | `careers.empower.example.com` | |
| `PORTAL_DOMAINS` | empty, or `candidate.emlynk.com=emlynk` | |
| `SMTP_HOST` | from your provider | |
| `SMTP_PORT` | `465` (TLS) or `587` (STARTTLS) | |
| `SMTP_USER` | from your provider | |
| `SMTP_PASSWORD` | from your provider | ✅ |
| `EMAIL_FROM` | `EMPOWER <no-reply@emlynk.com>` | |

**`empower-console`:**

| Variable | Production value | Sensitive |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` | |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` | ✅ |
| `APP_URL` | `https://app.empower.example.com` (Owner invites link to the staff app) | |

`NEXT_PUBLIC_*` values are compiled into the browser bundle. They are safe to expose, because RLS protects the data. **Never** give any other variable a `NEXT_PUBLIC_` prefix.

When you add a new variable that the build reads, also add it to `tasks.build.env` in `turbo.json`. Turborepo hides undeclared variables from builds.

### 4.3 Functions region

**Settings → Functions → Function Region.** Pick the region closest to your Supabase project, for example `bom1` for Mumbai or `sin1` for Singapore. Every page talks to the database, so this matters more than where your users are.

### 4.4 Domains

**Settings → Domains:**

- `empower-web`: add `app.empower.example.com`. Later add `*.careers.empower.example.com` and any custom portal domains.
- `empower-console`: add `console.empower.example.com`.

Vercel shows the DNS record to create for each one (usually a `CNAME` to Vercel). Wait until each domain shows **Valid Configuration**.

### 4.5 Deployment protection

Keep the default:
- **Production domains are public**, so users can reach the apps and pg_cron can reach the worker.
- **Preview deployments are protected** by Vercel Authentication.

### 4.6 An access token for GitHub

**Account Settings → Tokens → Create.** Scope it to your team, give it an expiry you will remember to renew, and name it `github-actions-empower`.

---

## 5. Configure GitHub

### 5.1 Push the repository

```sh
git remote add origin git@github.com:<you>/empower.git
git push -u origin main
```

The first push runs `deploy.yml`. Its CI job runs, but the migrate and deploy jobs are **skipped**, because `DEPLOY_ENABLED` isn't set yet. That's expected.

### 5.2 Repository variables and secrets

**Settings → Secrets and variables → Actions.**

**Variables** tab, repository level:

| Name | Value |
|---|---|
| `DEPLOY_ENABLED` | `true` (set this last, when everything else is ready) |
| `VERCEL_ORG_ID` | your Vercel Team ID |
| `VERCEL_WEB_PROJECT_ID` | `empower-web` Project ID |
| `VERCEL_CONSOLE_PROJECT_ID` | `empower-console` Project ID |

**Secrets** tab, repository level:

| Name | Value |
|---|---|
| `VERCEL_TOKEN` | the token from section 4.6 |

### 5.3 The `production` environment

**Settings → Environments → New environment → `production`.**

| Kind | Name | Value |
|---|---|---|
| Variable | `SUPABASE_URL` | `https://<ref>.supabase.co` |
| Variable | `APP_URL` | `https://app.empower.example.com` (used by the smoke test) |
| Variable | `CONSOLE_URL` | `https://console.empower.example.com` (used by the smoke test) |
| Secret | `SUPABASE_DB_URL` | the session pooler connection string (section 3.2) |
| Secret | `SUPABASE_SECRET_KEY` | `sb_secret_…` |

**Protection rules:**
- **Deployment branches and tags:** select **Selected branches** and add `main`, so only `main` can touch production.
- **Required reviewers** (optional): someone approves each production migration before it runs. You're asked at the *Migrate database* step, and once more for the smoke test.

### 5.4 Protect `main`

**Settings → Branches → Add rule** (or **Rulesets**) for `main`:

- **Require a pull request before merging.**
- **Require status checks to pass**, and select:
  - `Lint, boundaries, types, unit tests`
  - `Migrations, pgTAP, generated types`
  - `Build apps`
- **Require branches to be up to date before merging.**

The checks appear in the list after they have run once on a pull request.

---

## 6. First deployment

1. Set the repository variable `DEPLOY_ENABLED` to `true`.
2. Open **Actions → Deploy → Run workflow**, pick branch `main` and target `production`, then click **Run**. Or push a commit to `main`.

What happens:

| Job | What it does | Typical time |
|---|---|---|
| **CI** | The same checks as a pull request: lint, boundaries, catalogue drift, types, unit tests, pgTAP against a throwaway database, generated-types drift, build of both apps | 6–10 min |
| **Migrate database** | Prints the pending migrations (`--dry-run`), applies them (`supabase db push`), then upserts the module and permission catalogue | 1 min |
| **Deploy web / Deploy console** | In parallel for both apps: `vercel pull` (settings + env) → `vercel build --prod` → `vercel deploy --prebuilt --prod`. The deployment URL is written to the run summary. | 3–5 min each |
| **Smoke test production** | `/login` returns 200 on both apps, and the worker returns 401 without the secret | seconds |

```mermaid
sequenceDiagram
    autonumber
    participant GH as GitHub Actions
    participant SB as Supabase
    participant V as Vercel

    GH->>GH: CI jobs, reusing ci.yml
    GH->>SB: supabase db push --dry-run, list pending
    GH->>SB: supabase db push, apply migrations
    GH->>SB: rpc platform.sync_catalogue
    par web
        GH->>V: vercel pull, build, deploy --prebuilt --prod
    and console
        GH->>V: vercel pull, build, deploy --prebuilt --prod
    end
    GH->>V: Smoke test /login and /api/jobs/run
```

---

## 7. One-time setup after the first deployment

### 7.1 Tell pg_cron where the worker is

The migrations scheduled a pg_cron job (`jobs-worker`, every minute). It calls the app only once Vault knows the URL and secret. In Supabase, open **SQL Editor** and run:

```sql
select vault.create_secret('https://app.empower.example.com/api/jobs/run', 'jobs_worker_url');
select vault.create_secret('<the JOBS_SECRET from section 2>', 'jobs_worker_secret');
```

To check it's working, queue something (for example, invite someone), wait a minute, and look at the HTTP responses:

```sql
select status_code, created
from net._http_response
order by created desc
limit 5;
```

You want `200`. A `401` means the secret in Vault doesn't match `JOBS_SECRET` in Vercel.

### 7.2 Create the first platform operator

Operators are the only people who can use the console. There are none in a fresh database.

1. Go to **Authentication → Users → Add user → Create new user**. Enter your email and a strong password, and tick **Auto Confirm User**.
2. In the **SQL Editor**, run:

   ```sql
   insert into platform.operators (user_id)
   select id from auth.users where email = 'you@emlynk.com';
   ```

3. Sign in at `https://console.empower.example.com`.

Add later operators the same way. They are deliberately not managed from the console.

### 7.3 Create EMLYNK, the first tenant

In the console:

1. **New organization:** name `EMLYNK`, slug `emlynk`, country `LK`, time zone `Asia/Colombo`.
2. **Modules:** switch on the ones EMLYNK uses. Kernel modules are always on.
3. **Invite owner:** enter the Owner's name and email. They get the invite email, set a password at `/auth/set-password`, and land in `https://app.empower.example.com/emlynk`.

From then on, the Owner invites the rest of the team from **Team** in the staff app.

---

## 8. Check it works

- [ ] `https://app.empower.example.com/login` and `https://console.empower.example.com/login` load over HTTPS.
- [ ] The response headers include `Content-Security-Policy` and no `X-Powered-By`.
- [ ] The operator can sign in to the console. A non-operator is refused.
- [ ] The Owner's invite email arrives, its link works in a different browser, and setting a password lands in `/emlynk`.
- [ ] **Forgot password** sends an email, and the link works.
- [ ] Inviting a team member puts a notification email in the queue, and it is delivered within about a minute. `net._http_response` shows `200`.
- [ ] Switching a module off in the console removes it from the sidebar within a few minutes, and its pages return "not found".
- [ ] `https://app.empower.example.com/c/emlynk` returns 404. The portal is only reachable by its host.
- [ ] Supabase **Advisors → Security** shows no RLS warnings for the module schemas.

---

## 9. Day to day: shipping changes

### 9.1 The normal flow

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Developer
    participant PR as Pull request
    participant CI as ci.yml
    participant D as deploy.yml
    participant Prod as Supabase + Vercel

    Dev->>PR: Push a branch, open a PR
    PR->>CI: lint, types, tests, pgTAP, build
    CI-->>PR: Required checks green
    Dev->>PR: Review, merge
    PR->>D: Push to main
    D->>D: CI on the merged commit
    D->>Prod: Migrations, then catalogue
    D->>Prod: Both apps deployed
    D->>Prod: Smoke test
```

You never deploy by hand. Merging to `main` ships.

### 9.2 Writing migrations that deploy safely

The migration runs **before** the new app version goes live, so for a minute or two the **old** app runs against the **new** schema. Make every migration work with the code that is currently deployed. This pattern is called expand, then contract:

| Change | Safe way |
|---|---|
| Add a column | Add it as nullable or with a default. Ship code that uses it in the same or a later release. |
| Rename a column | Release 1: add the new column and write to both. Release 2: switch reads. Release 3: drop the old one. |
| Drop a column or table | First ship code that no longer uses it. Drop it in a later release. |
| Add a `not null` constraint | Backfill first, then add the constraint in a later migration. |
| Long-running backfill | Do it in batches through a job, not one big `update` in a migration. |

**Never edit a migration that has run in production.** `db push` tracks applied migrations by filename and won't re-run them. Write a new migration instead.

### 9.3 Changing environment variables

1. Change the value in Vercel (**Settings → Environment Variables**).
2. Redeploy: **Actions → Deploy → Run workflow → production**. Vercel bakes environment variables in at build time, so a redeploy is needed.

If you rotate `JOBS_SECRET`, update Vault too:

```sql
select vault.update_secret(id, '<new secret>')
from vault.secrets
where name = 'jobs_worker_secret';
```

### 9.4 Shipping a new module

1. Build it with `pnpm gen:module` ([adding-a-module.md](adding-a-module.md)), and merge it.
2. The pipeline creates its schema, syncs its permissions into the catalogue and deploys the code. The module is **off for every organization**, so nothing changes for users yet.
3. In Supabase, add the new schema to **Project Settings → Data API → Exposed schemas**.
4. In the console, switch the module on for the organizations that bought it.

### 9.5 Dependency and security updates

- Next.js, React and the other shared versions are pinned in the `catalog:` of `pnpm-workspace.yaml`. Bump them there, run `pnpm install`, and open a pull request. CI will tell you if something broke.
- Run `pnpm audit` regularly. `next build` itself refuses to build a Next.js version with known critical advisories, so an outdated pin shows up as a failed build.

---

## 10. Rolling back

### The apps

In the Vercel dashboard, open the project, then **Deployments**. Choose a previous production deployment and select **Instant Rollback**. It switches traffic in seconds, with no rebuild.

Then fix forward: revert the commit on `main` with a pull request, and let the pipeline deploy it. While a rollback is active, Vercel doesn't promote new production deployments automatically. Undo the rollback once the fix is deployed.

### The database

Migrations aren't rolled back automatically.
- **Fix forward:** write a new migration that undoes or repairs the change, and merge it. If you followed the expand-then-contract rules in section 9.2, the rolled-back app keeps working in the meantime.
- **If data was damaged:** Supabase Pro has daily backups, under **Database → Backups**. Point-in-time recovery is an add-on. Restoring replaces the whole database, so it's the last resort.

---

## 11. Optional: a staging environment

A staging environment lets you try a branch against a real hosted database before it reaches production.

```mermaid
flowchart LR
    branch["Any branch"] -- "Run workflow,<br/>target staging" --> d["deploy.yml"]
    d --> sdb[("Supabase<br/>empower-staging")]
    d --> pv["Vercel Preview deployment<br/>Preview env vars"]
    main["main"] -- push --> d2["deploy.yml"] --> pdb[("Supabase<br/>production")]
    d2 --> pp["Vercel Production"]
```

1. **Create a second Supabase project,** `empower-staging`. Repeat section 3 with staging hostnames. For the redirect URLs, allow your preview URLs, for example `https://*-<team>.vercel.app/**`.
2. **Add Vercel Preview variables.** In both Vercel projects, add the variables from section 4.2 for the **Preview** environment, using the staging Supabase values and staging URLs.
3. **Add a GitHub environment.** Create one called `staging` with the same variables and secrets as `production` (section 5.3), using staging values. Allow all branches.
4. **Deploy.** Go to **Actions → Deploy → Run workflow**, pick your branch and choose target `staging`. The workflow runs CI, migrates the staging database, and creates Vercel **preview** deployments. The URLs appear in the run summary.

**Notes:**
- **Staging can drift.** A branch's migrations land in staging even if the branch is never merged. Treat staging as disposable. To reset it to `main`, run `pnpm exec supabase db reset --remote=<staging session pooler URL> --no-seed`, then run the staging deploy from `main`, which pushes the catalogue again. Keep `--no-seed`: without it, the reset loads the local test accounts and their known password. **Never point this command at production.**
- **Preview deployments sit behind Vercel Authentication.** pg_cron in staging can't reach the worker unless you add a [protection bypass](https://vercel.com/docs/deployment-protection) to the Vault URL. Until then, run the worker by hand against the preview URL.

---

## 12. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Migrate fails with `network is unreachable` or a connection timeout | `SUPABASE_DB_URL` is the direct (IPv6) connection. Use the **session pooler** string (section 3.2). |
| Migrate fails with `password authentication failed` | The password in `SUPABASE_DB_URL` has symbols that aren't URL-encoded, or it's the wrong password. Reset it under **Database → Settings**. |
| `Catalogue push failed: … schema must be one of …` | `platform` isn't in the exposed schemas (section 3.3). |
| `Catalogue push failed: Invalid API key` | `SUPABASE_SECRET_KEY` in the GitHub environment is wrong or from another project. |
| Deploy fails at `vercel pull` with `Project not found` | `VERCEL_ORG_ID` or the project ID variable is wrong, or the token isn't scoped to that team. |
| Deploy fails with `No Next.js version detected` | The Vercel project's **Root Directory** isn't `apps/web` / `apps/console`. |
| The build can't find an environment variable | It isn't set for that Vercel environment (Production or Preview), or it's missing from `turbo.json` → `tasks.build.env`. |
| The build stops with a Next.js security error | The pinned Next.js version has a known advisory. Bump `next` in the `catalog:` of `pnpm-workspace.yaml`, and `eslint-config-next` in the root `package.json`. |
| Invite or reset links point to `localhost` | The Supabase **Site URL** or `APP_URL` in Vercel is wrong. |
| Invite link says "expired" straight away | An email scanner opened the link first. Links are single-use and land on `/auth/confirm`. Send it again, or allowlist the domain in the scanner. |
| Invite and reset emails never arrive | Custom SMTP isn't set up (section 3.6), or the sender domain isn't verified with your provider. Check **Authentication → Logs**. |
| App emails (notifications) never arrive | The worker isn't running (section 7.1): check `net._http_response`, and look in `jobs.dead_letters` for SMTP errors. |
| `net._http_response` shows `401` | The secret in Vault and `JOBS_SECRET` in Vercel differ. |
| `net._http_response` is empty | Vault secrets are missing, or no queue had messages. Check `select * from cron.job_run_details order by start_time desc limit 5;`. |
| Signed-in users see "not found" for their org | Their membership isn't active, or the organization is suspended. Check in the console. |
| A newly switched-on module doesn't appear | Sidebar access is cached for a few minutes: wait, or sign out and in. Check that its schema is exposed (section 9.4). |

---

## 13. Reference: every setting in one place

| Setting | Where | Value |
|---|---|---|
| `DEPLOY_ENABLED` | GitHub repo variable | `true` |
| `VERCEL_ORG_ID` | GitHub repo variable | Vercel Team ID |
| `VERCEL_WEB_PROJECT_ID` | GitHub repo variable | Project ID |
| `VERCEL_CONSOLE_PROJECT_ID` | GitHub repo variable | Project ID |
| `VERCEL_TOKEN` | GitHub repo secret | Vercel token |
| `SUPABASE_URL` | GitHub env variable (`production`, `staging`) | `https://<ref>.supabase.co` |
| `APP_URL`, `CONSOLE_URL` | GitHub env variable (`production`) | Production URLs, for the smoke test |
| `SUPABASE_DB_URL` | GitHub env secret | Session pooler connection string |
| `SUPABASE_SECRET_KEY` | GitHub env secret + Vercel (both projects) | `sb_secret_…` |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel (both projects) | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel (both projects) | `sb_publishable_…` |
| `APP_URL` | Vercel (both projects) | `https://app.empower.example.com` |
| `JOBS_SECRET` | Vercel (web) + Supabase Vault `jobs_worker_secret` | Random 32 bytes |
| `PORTAL_HOST_SUFFIX`, `PORTAL_DOMAINS` | Vercel (web) | Portal hosts |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` | Vercel (web) | Your SMTP provider |
| `jobs_worker_url` | Supabase Vault | `https://app.empower.example.com/api/jobs/run` |
| Exposed schemas | Supabase → Data API | `platform, identity, notify, jobs` + one per module |
| Site URL, redirect URLs | Supabase → Auth → URL Configuration | App URL; app and console `/**` |
| Sign-ups | Supabase → Auth | Off |
| Email templates | Supabase → Auth → Emails | `supabase/templates/*.html` |
| Custom SMTP | Supabase → Auth → Emails | Your SMTP provider |
| JWT signing keys | Supabase → JWT Keys | Asymmetric (ECC P-256) |
| Root Directory | Vercel (each project) | `apps/web`, `apps/console` |
| Node.js version | Vercel (each project) | 24.x |
| Function region | Vercel (each project) | Next to the Supabase region |
