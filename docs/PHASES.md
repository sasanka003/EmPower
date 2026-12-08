# EMPOWER roadmap

This file is the source of truth for what is built and what comes next. When a phase item changes state, update this file in the same change.

The design behind the roadmap is in [architecture.md](architecture.md) and the [ADRs](adr/README.md). Status was last checked against the code on 2026-12-08.

**Status key**

| Mark | Meaning |
|---|---|
| ✅ | Built and covered by tests |
| 🟡 | Partly built, or built but not yet verified |
| ⬜ | Not started |

**Cutover.** EMLYNK keeps using the old app (`emlynk-talent`) for each area until that phase's exit criteria pass. Then that area moves to EMPOWER.

## Overview

| Phase | Scope | State |
|---|---|---|
| 0: Foundations | Monorepo, CI, kernel modules, auth, proxy, shell, jobs, generator, console | ✅ Done (committed `d92a7a9` on `main`) |
| 1: Talent, assessments, starter kit | Files, candidates and portal, assessment builder, taking flow, AI scoring, EMLYNK starter kit | 🟡 In progress (on branch `phase-1`, not committed) |
| 2: Hiring, interviews, mailbox | Workflows, jobs, applications, evaluations, slot links, mailbox jobs | ⬜ |
| 3: Documents, people, onboarding, leave | E-sign, hire → employee, details forms, leave approvals | ⬜ |
| 4: Payroll, API v1, mobile release 1 | Payroll jobs, Hono `/api/v1` with OpenAPI, Expo app for employees | ⬜ |
| 5: Mobile release 2, second tenant | Manager and interviewer mobile, custom domains, per-org credentials, limits | ⬜ |

## Phase 0: Foundations ✅

| Item | State | Where / notes |
|---|---|---|
| pnpm + Turborepo monorepo, source-only packages | ✅ | `pnpm-workspace.yaml` with a version catalog, `turbo.json` |
| Shared config: ESLint boundaries, service-role ban, `select('*')` ban | ✅ | `eslint.config.mjs`, `packages/config` |
| CI: lint, module checks, catalogue drift, typecheck, unit, pgTAP, types drift, build | ✅ | `.github/workflows/ci.yml`. The last run on `main` was green on 2026-12-07 |
| Deploy: migrate, then deploy both apps | ✅ | `.github/workflows/deploy.yml`, [deployment.md](deployment.md) |
| Supabase with asymmetric JWT keys | 🟡 | Production step documented in [deployment.md §3.7](deployment.md). Local config doesn't set `signing_keys_path`. The code verifies with `getClaims()` either way |
| Kernel `platform` | ✅ | Orgs, catalogue, entitlements, operators, domains, access tokens (stored as hashes) |
| Kernel `identity` | ✅ | Memberships, roles, invites, audit log, `identity.auth_context` |
| Kernel `notify` | ✅ | Notifications, email queue |
| Kernel `settings` | ✅ (merged) | No separate module: organization settings are part of `platform` (`SettingsPage` from `@emlynk/platform/web`) |
| Auth package | ✅ | `@emlynk/auth`, `/server`, `/next`, `/next/proxy`. `/hono` and `/expo` are Phase 4 |
| `proxy.ts`: host → surface, session refresh, no DB | ✅ | `apps/web/proxy.ts` |
| Staff shell with nav built from manifests | ✅ | `@emlynk/ui` shell, `@emlynk/registry` |
| Jobs worker plus pg_cron every minute | ✅ | `apps/web/app/api/jobs/run`, `private.kick_worker` |
| Module generator | ✅ | `pnpm gen:module`. It does not add the key to `MODULES` in `eslint.config.mjs` |
| Minimal console | 🟡 | `apps/console`: orgs, modules, Owner invites. **The plan's MFA for operators is not built** |

**Exit criteria**

| Criterion | Met? |
|---|---|
| Two test organizations, and the cross-tenant pgTAP suite passes | ✅ |
| An Owner sees only the modules the organization has | ✅ |
| One auth query per request | ✅ by design: one `auth_context` RPC under `'use cache: private'`. Not measured in logs |
| CI green | ✅ |

## Phase 1: Talent, assessments, starter kit 🟡

**Exit criterion:** a candidate completes an *imported* assessment from start to finish, it is AI-scored, and it is finalized within 2 minutes of the deadline. **Not met yet.**

| # | Item | State | Notes |
|---|---|---|---|
| 1 | `files` kernel module | ✅ | One private bucket. Two-step signed uploads that check size and magic bytes. A cleanup queue. pgTAP `30_files` |
| 2 | `talent`: candidates, portal invites, candidate portal | ✅ | Portal is host-based (`<org>.<PORTAL_HOST_SUFFIX>` or `PORTAL_DOMAINS`). pgTAP `50_talent_tenancy`, Playwright `talent-portal.spec.ts`. The production `candidate.emlynk.com` mapping is a deploy-time `PORTAL_DOMAINS` entry |
| 3 | Assessment builder | ✅ | Draft with optimistic `revision`, immutable published versions, open/close, duplicate, pictures and materials. pgTAP `60_assessments_tenancy`, Playwright `assessments-builder.spec.ts` |
| 4 | Legacy export script (`tooling/export-legacy`) | ⬜ | Reads the old database read-only. Needs the owner's go-ahead and credentials |
| 5 | Starter kit store and import | ⬜ | The `platform.starter_kits` table, a `starterKit` field on manifests (`module-kit` doesn't have one yet), and a per-module import. Phase 1 imports email styles and templates, preset roles and assessments. Workflow and document templates wait for Phase 2 and 3, which create their modules |
| 6 | Assessment taking flow | ⬜ | Invites, attempts, autosave, candidate uploads, proctoring events, submit |
| 7 | Finalization as a delayed pgmq job | ⬜ | Must finalize within 2 minutes of the deadline |
| 8 | Scoring | ⬜ | MCQ auto-marking, a Gemini grading job (needs a `packages/ai`, not created), staff review UI |
| 9 | Candidate rendering of markdown instructions | ⬜ | The builder stores markdown and `image:<id>` references. Nothing renders them for candidates yet |
| 10 | Playwright: candidate takes an assessment | ⬜ | The plan's smoke test for the candidate surface |

**Suggested order:** 6 → 7 → 8 → 9 → 10, tested against a hand-built assessment. Then 4 → 5, and re-run the exit criterion against an imported assessment. The export can move earlier if the credentials are ready.

## Phase 2: Hiring, interviews, mailbox ⬜

Workflows (from imported templates), jobs, applications and evaluations, with pagination. Bulk actions and mailbox replies run as jobs. Pick-a-slot links are revocable.

**Exit:** a real job runs from start to finish. Nothing loops in the browser. The mailbox works with the tab closed.

## Phase 3: Documents, people, onboarding, leave ⬜

E-sign with revocable tokens (from imported templates). A hire event creates the employee and their membership. Details forms are configurable per organization. Leave has manager approvals.

**Exit:** hire → offer → sign → details → leave request → approval all pass. pgTAP covers manager-of and self access.

## Phase 4: Payroll, API v1, mobile release 1 ⬜

Payroll runs and payslips as jobs. Hono `/api/v1` with OpenAPI and a generated `packages/api-client`. An Expo app for employees, with `@emlynk/auth/expo`.

**Exit:** payroll runs for every employee with no browser tab open. The mobile build is in internal testing.

## Phase 5: Mobile release 2, second-tenant readiness ⬜

Manager and interviewer flows on mobile. Custom domains. Encrypted Zoho and SMTP credentials per organization. Usage limits. A runbook for data export and deletion.

**Exit:** a second organization is onboarded entirely from the console.

## Deferred items carried from Phase 0

- **Console MFA:** the plan requires it for operators. Add it before any operator other than the developer has access.
- **Playwright in CI:** today it runs only locally (`pnpm e2e`).
- **Manifest `lifecycle` (`onEnable`/`onDisable`) and `api` fields:** not in `module-kit` yet. Add `lifecycle` with the first module that seeds defaults (leave types), and `api` in Phase 4.
