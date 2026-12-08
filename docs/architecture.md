# EMPOWER architecture

EMPOWER is hiring and HR software sold to companies as a multi-tenant SaaS. Each customer is an **organization**. It gets the **modules** it pays for (talent, assessments, hiring, leave, payroll and so on), and everyone signs in through one shared auth layer. EMLYNK is the first tenant.

This document describes the system as built (Phase 0: the kernel), and the shape the later phases plug into. What is built so far, item by item, is tracked in [PHASES.md](PHASES.md). Diagrams are [Mermaid](https://mermaid.js.org), which GitHub and VS Code render.

**Related:**
- [Local setup](local-setup.md)
- [Deploying to Vercel](deployment.md)
- [Adding a module](adding-a-module.md)
- [Decision records](adr/README.md)

---

## Contents

1. [System context](#1-system-context)
2. [Runtime and deployment view](#2-runtime-and-deployment-view)
3. [Repository layout](#3-repository-layout)
4. [Package layers and dependency rules](#4-package-layers-and-dependency-rules)
5. [Modules](#5-modules)
6. [Tenancy: which organization a request is for](#6-tenancy-which-organization-a-request-is-for)
7. [Auth and permissions](#7-auth-and-permissions)
8. [Request lifecycle](#8-request-lifecycle)
9. [Data model](#9-data-model)
10. [Caching and freshness](#10-caching-and-freshness)
11. [Background jobs and events](#11-background-jobs-and-events)
12. [Surfaces and routes](#12-surfaces-and-routes)
13. [Security model](#13-security-model)
14. [Quality gates](#14-quality-gates)
15. [Where it is going: API and mobile](#15-where-it-is-going-api-and-mobile)
16. [Glossary](#16-glossary)

---

## 1. System context

Four kinds of people use EMPOWER. Each one reaches it through a different surface.

```mermaid
flowchart LR
    staff(["Staff<br/>HR, managers, interviewers, employees"])
    cand(["Candidates"])
    ops(["Platform operators<br/>EMLYNK team"])
    mobile(["Employees and managers<br/>on mobile, Phase 4"])

    subgraph empower["EMPOWER"]
        web["Staff app<br/>app.domain/org"]
        portal["Candidate portal<br/>org.careers.domain"]
        console["Setup console<br/>console.domain"]
        api["API v1<br/>/api/v1/orgs/id, Phase 4"]
    end

    supa[("Supabase<br/>Postgres, Auth, Storage,<br/>Queues, Cron, Vault")]
    smtp["SMTP provider"]

    staff --> web
    cand --> portal
    ops --> console
    mobile -.-> api

    web --> supa
    portal --> supa
    console --> supa
    api -.-> supa
    web -- "transactional email" --> smtp
    supa -- "auth email: invites, resets" --> smtp
```

| Surface | Who | What it's for |
|---|---|---|
| **Staff app** | Members of an organization | Daily work. What each person sees depends on the modules switched on and the permissions their role holds. |
| **Candidate portal** | Candidates of one organization | Applying, taking assessments, signing documents. It carries the organization's brand. A placeholder in Phase 0. |
| **Setup console** | EMLYNK platform operators only | Create organizations, switch modules on or off, suspend an organization, invite its first Owner, watch the job queues. |
| **API v1 + mobile app** | Employees and managers (Phase 4) | The same services, called over HTTP by the Expo app. |

---

## 2. Runtime and deployment view

Two Next.js apps run on Vercel. Both talk to one Supabase project, and both are built from this one repository.

```mermaid
flowchart TB
    subgraph vercel["Vercel"]
        subgraph webp["Project: empower-web, apps/web"]
            proxy["proxy.ts<br/>host to surface, session refresh"]
            rsc["Server Components and<br/>Server Actions"]
            worker["POST /api/jobs/run<br/>background worker, Node, 60 s"]
        end
        subgraph conp["Project: empower-console, apps/console"]
            cproxy["proxy.ts"]
            crsc["Server Components and<br/>Server Actions"]
        end
    end

    subgraph supabase["Supabase project"]
        auth["Auth<br/>one user pool"]
        rest["Data API, PostgREST<br/>exposed: platform, identity,<br/>notify, jobs"]
        subgraph pg["Postgres 17"]
            schemas["Module schemas<br/>platform, identity, notify, jobs"]
            private["private schema<br/>RLS helpers, not exposed"]
            pgmq["pgmq queues"]
            cron["pg_cron, every minute"]
            vault["Vault<br/>worker URL and secret"]
        end
        storage["Storage"]
    end

    smtp["SMTP provider"]

    proxy --> auth
    cproxy --> auth
    rsc --> rest
    crsc --> rest
    rest --> schemas
    schemas -. "RLS uses" .-> private
    cron -- "private.kick_worker<br/>only when a queue has messages" --> vault
    cron -- "pg_net POST, Bearer JOBS_SECRET" --> worker
    worker -- "service role" --> pgmq
    worker --> smtp
    auth --> smtp
```

**Key points:**
- **The apps are stateless.** All state lives in Supabase. Any Vercel instance can serve any request.
- **Proxy makes no database calls.** It maps the host to a surface, refreshes the session cookie and sends signed-out visitors to `/login`.
- **Background work doesn't depend on a browser.** pg_cron wakes the worker route every minute, but only when a queue has messages.
- **The console is a separate deployment** on its own host. Apart from the worker, it is the only app allowed to use the Supabase service role for platform-wide actions.

How to set this up: [deployment.md](deployment.md).

---

## 3. Repository layout

A pnpm + Turborepo monorepo. Internal packages ship **TypeScript source** with no build step; Next.js compiles them as part of each app.

```
apps/
  web/                staff app + candidate portal (Next.js 16)
  console/            setup console for platform operators (Next.js 16)
  mobile/             Expo app (Phase 4, not created yet)
packages/
  config/             shared tsconfig, Next config (security headers, Tailwind), eslint presets
  core/               AppError, ActionResult, pagination, validation, logger, cache tags
  db/                 Supabase client factories (cookie, browser, service) + generated types
  auth/               the shared auth contract (section 7)
  ui/                 EMLYNK design system: components, app shells, form hooks
  email/              branded email layout + SMTP transport
  jobs/               queue client, event publishing, the worker runtime
  module-kit/         defineModule() and registry building
  registry/           the list of modules in this build
  modules/
    platform/         kernel: organizations, modules, catalogue, operators
    identity/         kernel: members, roles, invites, audit log
    notify/           kernel: in-app notifications, email queue
supabase/
  config.jsonc        local stack config (ports 554xx, exposed schemas, auth templates)
  migrations/         <timestamp>_<module>_<what>.sql
  seed/               00_catalogue.sql (generated), 10_dev.sql (local accounts only)
  templates/          auth email templates (invite, recovery)
  tests/database/     pgTAP tests
tooling/scripts/      catalogue-sync, check-modules, db-types
turbo/generators/     the module scaffold (pnpm gen:module)
.github/workflows/    ci.yml (checks), deploy.yml (migrate + Vercel)
docs/                 this documentation + ADRs
```

---

## 4. Package layers and dependency rules

Packages form layers, and imports only point downwards. The rules are enforced by lint, by `pnpm check:modules` and by pnpm's strict `node_modules`. They are not just conventions.

```mermaid
flowchart TB
    subgraph L4["Apps"]
        web["apps/web"]
        console["apps/console"]
    end
    subgraph L3["Composition"]
        registry["@emlynk/registry"]
    end
    subgraph L2["Modules"]
        platform["@emlynk/platform"]
        identity["@emlynk/identity"]
        notify["@emlynk/notify"]
        future["future: talent, assessments,<br/>hiring, leave, payroll"]
    end
    subgraph L1["Kernel packages"]
        auth["@emlynk/auth"]
        ui["@emlynk/ui"]
        jobs["@emlynk/jobs"]
        email["@emlynk/email"]
        kit["@emlynk/module-kit"]
        db["@emlynk/db"]
        core["@emlynk/core"]
    end

    web --> registry
    web --> L2
    console --> platform
    console --> identity
    registry --> L2
    notify --> identity
    identity --> platform
    future -.-> identity
    L2 --> auth
    L2 --> ui
    L2 --> kit
    notify --> jobs
    notify --> email
    auth --> db
    jobs --> db
    db --> core
    auth --> core
    kit --> core
```

| Rule | Enforced by |
|---|---|
| A module imports another module only through its public entry (`@emlynk/<key>`, or `/domain` for pure rules), never its files | eslint `no-restricted-imports` |
| A module's `package.json` dependencies match its manifest's `dependsOn` | `pnpm check:modules` |
| The service-role client (`@emlynk/db/service`) is used only in `server/system/**`, `server/handlers/**`, the worker route, the console and tooling | eslint |
| No `select('*')`: list the columns you need | eslint `no-restricted-syntax` |
| Undeclared imports don't resolve | pnpm strict `node_modules` |
| `PermissionKey`, `ModuleKey` and the catalogue seed match the manifests | `pnpm catalogue:sync --check` in CI |

---

## 5. Modules

### 5.1 What a module is

A module is one package under `packages/modules/<key>`. It owns one Postgres schema named after its key, and it describes itself in a **manifest**. The platform reads the manifests to build the permission catalogue, the navigation, the job registry and the event subscriptions. No central file lists what a module can do.

```mermaid
flowchart LR
    subgraph pkg["packages/modules/key/src"]
        manifest["manifest.ts<br/>defineModule"]
        index["index.ts<br/>public contract"]
        domain["domain/<br/>pure rules + zod,<br/>shareable with mobile"]
        subgraph server["server/"]
            queries["queries.ts<br/>reads"]
            services["services.ts<br/>writes, authorize first"]
            system["system/<br/>service-role code"]
            handlers["handlers/<br/>queue and event handlers"]
        end
        webui["web/<br/>pages and components"]
    end
    route["apps/web/app/org/key/page.tsx<br/>one-line route"]
    sql[("schema named after key<br/>tables + RLS")]

    route --> webui
    webui --> queries
    webui --> services
    services --> domain
    queries --> sql
    services --> sql
    handlers --> system
    system --> sql
    index --> services
    index --> domain
```

### 5.2 The manifest

An example of what a future module's manifest will look like:

```ts
export default defineModule({
  key: "leave",                       // also the Postgres schema
  name: "Leave",
  description: "Leave requests, approvals and balances.",
  tier: "optional",                   // "kernel" modules are always on
  dependsOn: [{ key: "people" }],
  permissions: [
    { key: "leave.requests.view", label: "See leave requests", description: "…" },
    { key: "leave.requests.manage", label: "Approve leave", description: "…", implies: ["leave.requests.view"] },
  ],
  nav: [{ surface: "staff", section: "People", label: "Leave", href: "leave", icon: "calendar", requires: { anyPermission: ["leave.requests.view"] } }],
  jobs: [{ queue: "leave_reminders", handler: () => import("./server/handlers/reminders") }],
  emits: ["leave.request_decided"],
  subscribes: [{ event: "people.employee_created", handler: () => import("./server/handlers/on-employee") }],
});
```

| What the manifest declares | What the platform does with it |
|---|---|
| `permissions` | Synced into `platform.permission_catalogue`; generates the `PermissionKey` type; shown in the role editor |
| `dependsOn` | The console won't switch a module on without its dependencies; `check:modules` matches `package.json` |
| `nav` | The sidebar is built from all manifests, filtered by the caller's permissions and enabled modules |
| `jobs` | The worker drains each queue and calls the handler |
| `emits` / `subscribes` | The worker fans each event out to every subscribing module that is switched on for that org |

### 5.3 Current and planned modules

| Module | Tier | Status | Owns |
|---|---|---|---|
| `platform` | kernel | ✅ Phase 0 | Organizations, module catalogue and entitlements, operators, domains, access tokens |
| `identity` | kernel | ✅ Phase 0 | Memberships, roles, invites, audit log, `auth_context` |
| `notify` | kernel | ✅ Phase 0 | In-app notifications, the email queue |
| `files` | kernel | ✅ Phase 1 | Storage paths `org/<id>/<module>/…`, signed URLs |
| `talent` | optional | ✅ Phase 1 | Candidates per organization |
| `assessments` | optional | 🟡 Phase 1 (builder done) | Builder, taking flow, AI scoring, finalization jobs |
| `hiring` | optional | Phase 2 | Workflows, jobs, applications, evaluations |
| `interviews` | optional | Phase 2 | Slots, panels, pick-a-slot links |
| `mailbox` | optional | Phase 2 | Per-organization Zoho mailbox, reply jobs |
| `documents` | optional | Phase 3 | Templates, PDF, e-signatures |
| `people` | optional | Phase 3 | Employees, managers |
| `onboarding` | optional | Phase 3 | Configurable details forms |
| `leave` | optional | Phase 3 | Requests, approvals, balances |
| `payroll` | optional | Phase 4 | Runs, payslips, country packs (EPF/ETF) |

### 5.4 How modules talk to each other

```mermaid
flowchart LR
    subgraph sync["Commands: synchronous"]
        A1["hiring service"] -- "imports createEmployee<br/>from @emlynk/people" --> B1["people/index.ts"]
    end
    subgraph async["Side effects: events through the queue"]
        A2["hiring service"] -- "publishEvent<br/>hiring.candidate_hired" --> Q[["platform_events"]]
        Q --> W["worker fan-out"]
        W --> P["people handler"]
        W --> N["notify handler"]
    end
```

- **Use a command** when the caller needs the result now and is allowed to depend on the other module (`dependsOn`).
- **Use an event** for side effects: other modules reacting, emails, anything that may fail and retry. Delivery is at least once, so handlers must be idempotent.

---

## 6. Tenancy: which organization a request is for

Every tenant table has an `organization_id`. The organization always comes from **the request** (the path or the host), never from a JWT claim. One person can belong to several organizations, with a different role in each, and keep several tabs open on different ones.

```mermaid
flowchart TD
    req["Incoming request"] --> host{"Host listed in<br/>PORTAL_DOMAINS?"}
    host -- yes --> portalA["Portal of the mapped org<br/>rewrite to /c/org/..."]
    host -- no --> suffix{"Host is org dot<br/>PORTAL_HOST_SUFFIX?"}
    suffix -- yes --> portalB["Portal of that org<br/>rewrite to /c/org/..."]
    suffix -- no --> staff["Staff surface"]
    staff --> direct{"Path starts<br/>with /c/ ?"}
    direct -- yes --> nf["404: a portal is only<br/>reachable by its host"]
    direct -- no --> signed{"Signed in?"}
    signed -- no --> login["/login?next=..."]
    signed -- yes --> path["/org-slug/... : org from the path<br/>/ : organization picker"]
```

| Surface | Where the org comes from | Example |
|---|---|---|
| Staff app | Path | `app.empower.example.com/emlynk/team` |
| Candidate portal | Host | `emlynk.careers.empower.example.com`, or a custom domain via `PORTAL_DOMAINS` |
| API and mobile (Phase 4) | Path | `/api/v1/orgs/<org-id>/leave/requests` |

**Unknown hosts are treated as the staff app.** That includes Vercel preview URLs and `localhost`.

---

## 7. Auth and permissions

### 7.1 One query answers "who is this, here?"

`identity.auth_context(org)` returns, in one round trip:

- the organization (id, slug, name, brand), but only if it is active;
- the caller's membership and role;
- the modules switched on for this organization;
- the caller's **effective permissions**.

```mermaid
flowchart LR
    role["Role permissions<br/>Owner and Admin hold *"] --> inter(("intersect"))
    mods["Permissions of modules<br/>switched on for the org,<br/>kernel always on"] --> inter
    inter --> eff["Effective permissions"]
    eff --> nav["Sidebar items"]
    eff --> pages["Page guards"]
    eff --> svc["Service checks"]
    eff --> rls["RLS policies<br/>private.orgs_where"]
```

Because entitlement is folded into permissions, **switching a module off removes it everywhere at once**: from the navigation, the pages, the services and the database. New modules reach Owners and Admins automatically, because they hold `*`.

### 7.2 The auth package

| Import | Runs in | Gives you |
|---|---|---|
| `@emlynk/auth` | anywhere, including React Native | `AuthContext`, `can`, `requirePermission`, `requireModule`, `PermissionKey`, `ModuleKey` |
| `@emlynk/auth/server` | any server | `resolveAuth`, `audit`, `unwrap`, `toAppError` |
| `@emlynk/auth/next` | Next.js | `getDb`, `getAuth`, `getAuthContext`, `getSessionUser`, page guards, `defineAction` |
| `@emlynk/auth/next/proxy` | `proxy.ts` | Session refresh |

### 7.3 Three layers of checks

```mermaid
flowchart LR
    page["Page guard<br/>redirect or not found"] --> service["Service<br/>requirePermission"] --> rls["RLS<br/>organization_id in orgs_where"]
```

1. **Pages** check access so they can show the right thing: a not-found page, or a redirect to login. Layouts are **never** the security boundary.
2. **Services** authorize themselves. Every service takes `ctx: AuthContext` first and checks its own permission, so it is safe to call from a page, an action, the API or mobile.
3. **RLS** is the backstop. Policies use `organization_id in (select private.orgs_where('<permission>'))`, so even a bug above can't read another tenant's rows.

### 7.4 Guard triggers against privilege escalation

Database triggers on roles and memberships enforce these rules:

- There is exactly one Owner per organization. Ownership moves only through `identity.transfer_ownership`.
- Nobody can edit their own membership.
- Only the Owner manages Admins.
- You can give a role, or put a permission into a role, only if you already hold everything it grants.
- System roles can't be changed.

### 7.5 Sign-in flows

All accounts are created by invitation (`enable_signup` is off). Email links carry a `token_hash` and land on the app's `/auth/confirm`, so they work in any browser, not only the one that requested them.

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Owner or Admin
    participant Web as Staff app
    participant Auth as Supabase Auth
    participant Mail as Inbox
    actor New as New member

    Admin->>Web: Invite email and role, Team page
    Web->>Auth: inviteUserByEmail, redirectTo APP_URL
    Web->>Web: Membership row, status invited
    Auth->>Mail: Invite email, link to /auth/confirm with token_hash
    New->>Web: Opens the link
    Web->>Auth: verifyOtp with token_hash, type invite
    Web-->>New: Redirect to /auth/set-password
    New->>Web: Chooses a password
    Web->>Auth: updateUser with the password
    Web->>Web: identity.accept_invites, status active
    Web-->>New: Redirect to / and into the org
```

Password reset follows the same path with `type=recovery`.

---

## 8. Request lifecycle

### 8.1 Reading a page

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant P as proxy.ts
    participant L as Org layout
    participant Pg as Page
    participant A as auth/next
    participant DB as Supabase

    B->>P: GET /emlynk/team
    P->>P: Host to surface, refresh session cookie, no DB calls
    P->>L: Continue
    L-->>B: Static shell streams first
    L->>A: getAuth for the sidebar, privately cached for minutes
    A->>DB: rpc identity.auth_context
    Pg->>A: requirePagePermission team view
    A-->>Pg: AuthContext, deduplicated per request
    Pg->>DB: queries.ts, explicit columns, keyset page, RLS applies
    DB-->>Pg: Rows
    Pg-->>B: Content streams into Suspense
```

### 8.2 Changing data (Server Action)

```mermaid
sequenceDiagram
    autonumber
    participant F as Form
    participant D as defineAction
    participant S as Service
    participant DB as Postgres
    participant C as Next cache

    F->>D: action with org and FormData
    D->>D: Fresh auth context, never cached
    D->>D: zod parse, field errors go back to the form
    D->>S: service with ctx and input
    S->>S: requirePermission
    S->>DB: Write, RLS checks again
    S->>DB: audit with actor, action, entity
    S-->>D: Mutation with data and cache tags
    D->>C: updateTag for each tag, then refresh
    D-->>F: ActionResult, ok or error
```

Nothing calls `revalidatePath` or `router.refresh()`. Services say exactly which data changed, using tags.

### 8.3 Summary

```
proxy.ts        host → surface, session refresh, signed-out → /login     (no DB)
layout          static shell; sidebar streams from privately cached auth facts
page            guard → queries (RLS) → render, inside <Suspense>
Server Action   defineAction → fresh auth → zod → service (authorizes) → tags → refresh
database        RLS checks the same permissions again
```

---

## 9. Data model

### 9.1 Schemas

| Schema | Exposed through the Data API | Holds |
|---|---|---|
| `platform` | yes | Organizations, module catalogue, entitlements, operators, domains, access tokens |
| `identity` | yes | Roles, memberships, audit log, `auth_context`, `my_orgs` |
| `notify` | yes | Notifications |
| `jobs` | yes (service role only) | Dead letters and the queue functions |
| `private` | **no** | `security definer` helpers used by RLS (`orgs_where`, `effective_permissions`, `my_org_ids`), guard triggers, `kick_worker`, `publish_event` |
| `pgmq` | no | Queues: `platform_events`, `platform_deliveries`, `notify_email`, plus one per module job |
| `<module key>` | yes | One per module, added by the generator |

### 9.2 Kernel tables

```mermaid
erDiagram
    auth_users ||--o{ identity_memberships : "joins orgs via"
    auth_users ||--o| platform_operators : "may be"
    platform_organizations ||--o{ identity_memberships : has
    platform_organizations ||--o{ identity_roles : defines
    identity_roles ||--o{ identity_memberships : "assigned to"
    platform_organizations ||--o{ platform_org_modules : "switches on"
    platform_modules ||--o{ platform_org_modules : "enabled as"
    platform_modules ||--o{ platform_permission_catalogue : declares
    platform_organizations ||--o{ platform_org_domains : "portal domains"
    platform_organizations ||--o{ platform_access_tokens : issues
    platform_organizations ||--o{ identity_audit_log : records
    platform_organizations ||--o{ notify_notifications : has
    auth_users ||--o{ notify_notifications : receives

    platform_organizations {
        uuid id PK
        text slug UK
        text name
        text status "active or suspended"
        text plan
        text country
        text time_zone
        text locale
        jsonb brand
    }
    platform_modules {
        text key PK
        text name
        text tier "kernel or optional"
        text_array depends_on
    }
    platform_permission_catalogue {
        text key PK "module.entity.action"
        text module_key FK
        text label
        text_array implies
    }
    platform_org_modules {
        uuid organization_id PK
        text module_key PK
        boolean enabled
    }
    platform_operators {
        uuid user_id PK
    }
    platform_org_domains {
        text domain PK
        uuid organization_id FK
    }
    platform_access_tokens {
        uuid id PK
        uuid organization_id FK
        text purpose
        uuid subject_id
        bytea token_hash UK "SHA-256, never the token"
        timestamptz expires_at
        timestamptz used_at
        timestamptz revoked_at
    }
    identity_roles {
        uuid id PK
        uuid organization_id FK
        text key
        text name
        text_array permissions "star means all"
        boolean is_system
    }
    identity_memberships {
        uuid id PK
        uuid organization_id FK
        uuid user_id FK
        uuid role_id FK
        text status "invited, active, disabled"
        citext email
    }
    identity_audit_log {
        bigint id PK
        uuid organization_id FK
        uuid actor_id FK
        text action
        text entity
        jsonb data
    }
    notify_notifications {
        uuid id PK
        uuid organization_id FK
        uuid recipient_id FK
        text kind
        text title
        timestamptz read_at
    }
    auth_users {
        uuid id PK
        text email
    }
```

### 9.3 Rules every table follows

These are checked by the pgTAP meta-tests in `supabase/tests/database/00_meta.test.sql`:

- RLS is on for every table in an exposed schema.
- Tenant tables have `organization_id`, and it leads their composite indexes.
- Every foreign key is indexed.
- `security definer` functions live in `private`, or are revoked from `authenticated`.

Two more rules apply to every table but are not tested:

- Multi-table invariants run as SQL functions, so each one is a single transaction. Today that covers creating an organization and transferring ownership; hiring and approving leave come later.
- A role always belongs to the same organization as the membership that uses it. A composite foreign key on `(organization_id, role_id)` enforces this.

### 9.4 Migrations

- **Naming:** `supabase/migrations/<timestamp>_<module>_<what>.sql`.
- **Forward-only:** never edit a migration that has run in production. Write a new one.
- **Generated types:** `packages/db/src/database.types.ts`, produced by `pnpm db:types`. CI fails if they're stale.
- **The catalogue:** module and permission rows come from the manifests, not from migrations. Locally they arrive through `seed/00_catalogue.sql`. In production the deploy pipeline runs `pnpm catalogue:sync --push`.

---

## 10. Caching and freshness

| Data | How it's cached | How it's refreshed |
|---|---|---|
| Session user, auth context for the sidebar | `'use cache: private'` + `cacheLife("minutes")`, so authenticated pages can be prefetched | Expires within minutes. Actions always resolve auth fresh. |
| Auth context within one request | React `cache()` | Per request |
| Reference data (module catalogue; later org brand, roles, templates) | `"use cache"` + `cacheTag` | `updateTag` from the service that changed it |
| Page data (lists, records) | Not cached. Streamed per request inside `<Suspense>`. | N/A |

**Tags:**
- **Format:** `org:<id>:<module>:<entity>[:<id>]`, built with `orgTag()` from `@emlynk/core`. Tags never contain personal data.
- **Who applies them:** services return the tags they changed, and `defineAction` applies them.

**Static shell plus streaming:** `cacheComponents` and `partialPrefetching` are on. Every route prerenders a static shell, and request-bound content streams in. Each segment has a `loading.tsx` skeleton.

**Supabase clients and the clock.** supabase-js reads `Date.now()` when it loads a session. Next 16 allows that only inside `'use cache: private'` or after `connection()`. So:
- `getDb()` calls `connection()` first;
- the cached auth lookups build their own client inside their private cache;
- pages must not create Supabase clients any other way.

---

## 11. Background jobs and events

Queues are Supabase Queues (**pgmq**) in Postgres. **pg_cron** wakes the worker. Nothing depends on a browser tab being open.

```mermaid
sequenceDiagram
    autonumber
    participant Svc as Service or SQL function
    participant Q as pgmq
    participant Cron as pg_cron, every minute
    participant V as Vault
    participant W as /api/jobs/run
    participant H as Module handlers

    Svc->>Q: publishEvent to platform_events, or enqueue to a module queue
    Cron->>Cron: private.kick_worker
    Cron->>Q: Is any queue non-empty?
    Cron->>V: Read jobs_worker_url and jobs_worker_secret
    Cron->>W: HTTP POST with Bearer JOBS_SECRET
    W->>W: Constant-time secret check, else 401
    W->>Q: Stage 1, fan events out to platform_deliveries, one per subscribing module that is on
    W->>H: Stage 2, run each delivery's handler
    W->>H: Stage 3, drain module queues such as notify_email
    H-->>Q: complete, or retry_later with backoff, or bury in jobs.dead_letters
```

- **Budget:** each run stops claiming new work after about 50 seconds (`maxDuration` is 60).
- **Retries:** failures back off exponentially (30 s, doubling, capped at one hour). After `maxAttempts` they are dead-lettered into `jobs.dead_letters`.
- **Delivery:** at least once, so handlers must be idempotent.
- **Visibility:** the console home page shows queue depths.
- **Locally:** the Vault secrets aren't set, so cron does nothing. Run the worker by hand; see [local-setup.md](local-setup.md#8-background-jobs).

---

## 12. Surfaces and routes

### Staff app (`apps/web`)

| Route | What |
|---|---|
| `/login`, `/forgot` | Sign in; request a reset email |
| `/auth/confirm` | Where email links land (`token_hash`) |
| `/auth/set-password` | First password (invite) or new password (recovery) |
| `/` | Organization picker (goes straight in if you have only one) |
| `/<org>` | Home |
| `/<org>/team` | Members and invites |
| `/<org>/roles`, `/<org>/roles/new`, `/<org>/roles/<id>` | Roles and the permission editor |
| `/<org>/audit` | Audit log |
| `/<org>/notifications` | Notifications |
| `/<org>/settings` | Organization profile and brand |
| `/<org>/<module>/…` | One folder per module, each a one-line route into the module's `web/` |
| `/c/<org>/…` | Candidate portal. Reachable only by a portal host. |
| `POST /api/jobs/run` | Background worker (Bearer `JOBS_SECRET`) |

Route files are thin: `export default function Page(props) { return <TeamPage {...props} /> }`. The logic lives in the module.

### Setup console (`apps/console`)

| Route | What |
|---|---|
| `/login` | Operator sign-in (non-operators are refused) |
| `/` | All organizations + queue depths |
| `/orgs/new` | Create an organization |
| `/orgs/<id>` | Status, modules (with dependency checks), members, invite the Owner |

---

## 13. Security model

| Concern | Control |
|---|---|
| Tenant isolation | `organization_id` on every row, RLS through `private.orgs_where`, a pgTAP isolation test for each module |
| Over-privileged code | Service role allowed only in `server/system`, handlers, the worker and the console (lint) |
| Privilege escalation | Guard triggers on roles and memberships (section 7.4) |
| Sign-up abuse | Sign-ups off. Accounts come only from invitations. |
| Passwords | At least 10 characters, enforced by Auth and the app |
| Email links | `token_hash` + `verifyOtp`; `?next=` only accepts same-site paths (`safeNext`) |
| Link tokens (Phase 1+) | `platform.access_tokens` stores a SHA-256 hash, with expiry, single use and revocation |
| Worker endpoint | Bearer secret compared in constant time; the route is excluded from the proxy |
| Browser hardening | CSP, `X-Frame-Options`, `Referrer-Policy` and more from `@emlynk/config/next`; `poweredByHeader` off |
| Caching leaks | Cached functions take ids only (never tokens or emails), and tags never contain personal data |
| Suspended orgs | `auth_context` and the RLS helpers only count active organizations and active memberships, so members of a suspended org get "not found" and no data |
| Audit | `audit()` on every service write: actor, action, entity, data |

---

## 14. Quality gates

| Gate | Command | In CI |
|---|---|---|
| Lint + module boundaries | `pnpm lint` | ✅ |
| Module contracts | `pnpm check:modules` | ✅ |
| Catalogue matches manifests | `pnpm catalogue:sync --check` | ✅ |
| Types | `pnpm typecheck` | ✅ |
| Unit tests (vitest) | `pnpm test` | ✅ |
| Database: tenancy, guards, meta-tests (pgTAP) | `pnpm db:test` | ✅ |
| Generated DB types match the schema | `pnpm db:types` + `git diff` | ✅ |
| Production build of both apps | `pnpm build` | ✅ |
| Playwright smoke tests per surface | partly: candidate portal sign-in and the assessment builder, run locally with `pnpm e2e` | Phase 1 |

```mermaid
flowchart LR
    pr["Pull request"] --> ci
    main["Push to main"] --> deploy
    subgraph ci["ci.yml"]
        check["check<br/>lint, modules, catalogue,<br/>types, unit tests"]
        dbj["database<br/>migrations, pgTAP,<br/>types drift"]
        build["build<br/>both apps"]
        check --> build
    end
    subgraph deploy["deploy.yml"]
        ci2["CI, the same jobs"] --> migrate["migrate<br/>supabase db push,<br/>catalogue push"] --> vercel["deploy<br/>web + console<br/>Vercel CLI"]
    end
```

The details are in [deployment.md](deployment.md).

---

## 15. Where it is going: API and mobile

Services are already transport-agnostic: `(ctx, input) => Mutation`. Phase 4 adds an HTTP layer over the same services, and an Expo app on top of it.

```mermaid
flowchart TB
    subgraph clients["Clients"]
        webc["Staff app<br/>Server Components + Actions"]
        mob["Expo app<br/>employees, managers"]
    end
    subgraph server["apps/web"]
        actions["defineAction"]
        hono["Hono /api/v1/orgs/orgId/module<br/>Bearer JWT, entitlement middleware"]
        svc["Module services"]
    end
    shared["Shared with mobile:<br/>@emlynk/auth core, module domain zod schemas,<br/>generated api-client"]
    db[("Postgres + RLS")]

    webc --> actions --> svc
    mob --> hono --> svc
    svc --> db
    mob -.-> shared
```

**What's already in place:**
- **Code that runs on mobile.** `@emlynk/auth` (core) and every module's `domain/` import nothing from Node or Next, so they can run in React Native.
- **Mobile navigation.** Manifests can declare `nav` items with `surface: "mobile"`, so modules show up in the mobile menu the same way they do in the web sidebar.
- **Tenant from the path.** The API will take the org from the path (`/orgs/:orgId`), as the staff app does, so a token never decides which tenant a request is for.

---

## 16. Glossary

| Term | Meaning |
|---|---|
| **Organization (org, tenant)** | A customer company. Everything a tenant owns carries its `organization_id`. |
| **Module** | A package that owns one feature area, one Postgres schema and a manifest |
| **Kernel module** | Always on for every organization (platform, identity, notify; later files) |
| **Entitlement** | A module switched on for an organization (`platform.org_modules`) |
| **Effective permissions** | Role permissions ∩ permissions of enabled modules |
| **Operator** | An EMLYNK staff member allowed into the console (`platform.operators`) |
| **Surface** | Staff app, candidate portal, console, or (later) mobile |
| **Starter kit** | Templates (email, roles, assessments, workflows, documents) copied into a new organization (Phase 1) |
| **Catalogue** | The modules and permissions recorded in the database, generated from the manifests |
