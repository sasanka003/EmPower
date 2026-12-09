# EMPOWER roadmap

This file is the source of truth for what is built and what comes next. When a phase item changes state, update this file in the same change.

The design behind the roadmap is in [architecture.md](architecture.md) and the [ADRs](adr/README.md). Status was last checked against the code on 2026-12-09.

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
| 2: Hiring, interviews, mailbox | Workflows, jobs, applications, evaluations, slot links, mailbox jobs | 🟡 Exit criterion passes locally; Zoho not yet run against a live account (on branch `phase-1`, not committed) |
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

**Exit criterion:** a candidate completes an *imported* assessment from start to finish, it is AI-scored, and it is finalized within 2 minutes of the deadline. **Met except AI scoring:** `starter-kit.spec.ts` imports, takes, and finalizes (within 2 minutes, tab closed); the Gemini step is blocked by the API key's quota ("You exceeded your current quota"). Re-run `pnpm e2e tests/starter-kit.spec.ts` once the key has quota.

| # | Item | State | Notes |
|---|---|---|---|
| 1 | `files` kernel module | ✅ | One private bucket. Two-step signed uploads that check size and magic bytes. A cleanup queue. pgTAP `30_files` |
| 2 | `talent`: candidates, portal invites, candidate portal | ✅ | Portal is host-based (`<org>.<PORTAL_HOST_SUFFIX>` or `PORTAL_DOMAINS`). pgTAP `50_talent_tenancy`, Playwright `talent-portal.spec.ts`. The production `candidate.emlynk.com` mapping is a deploy-time `PORTAL_DOMAINS` entry |
| 3 | Assessment builder | ✅ | Draft with optimistic `revision`, immutable published versions, open/close, duplicate, pictures and materials. pgTAP `60_assessments_tenancy`, Playwright `assessments-builder.spec.ts` |
| 4 | Legacy export script (`tooling/export-legacy`) | 🟡 | Built and unit-tested (`@emlynk/export-legacy`): select queries and storage downloads only. Writes `out/<key>/kit.json` and `files/`. Approved by the owner; **not yet run against the old database** (needs `LEGACY_SUPABASE_URL` and `LEGACY_SUPABASE_SERVICE_KEY` in `tooling/export-legacy/.env`) |
| 5 | Starter kit store and import | ✅ | `platform.starter_kits` and `platform.kit_imports`, `pnpm kit:load <folder>`, Apply in the console. `platform.starter_kit_applied` → each module with a section imports it (identity: roles, mapped to current permissions; assessments: drafts with copied files). Idempotent by role key and assessment slug. Email templates (`mailbox`), workflow (`hiring`) and document templates (`documents`) wait in the kit until those modules exist; email styles were code in the old app and are already `@emlynk/email`'s layout. pgTAP `05_platform_starter_kits`, Playwright `starter-kit.spec.ts` |
| 6 | Assessment taking flow | ✅ | Invites from an assessment's Candidates page, one attempt per candidate (`start_attempt`), autosave with retry, candidate uploads, proctoring events (tab, focus, paste), submit. Candidates reach assessments data only through service-role code keyed by their portal session. pgTAP `61_assessments_attempts` |
| 7 | Finalization as a delayed pgmq job | ✅ | `start_attempt` queues `assessments_finalize` for the deadline plus 30 s; `kick_worker` runs within the minute. The Playwright test closes the tab and sees the attempt finalized 36 s after the deadline. Opening an expired attempt also submits it |
| 8 | Scoring | ✅ | MCQ marked at submit (`auto` evaluations), one Gemini job per remaining task (`packages/ai`, REST, `GEMINI_API_KEY`), staff Submissions list and review page with per-point scores, re-run AI, mark reviewed. A reviewer's score wins over AI and automatic ones. Without a key, answers go straight to review. **Not yet run against the real Gemini API** |
| 9 | Candidate rendering of markdown instructions | ✅ | `Markdown` in `@emlynk/ui/shell/markdown` (react-markdown, GFM), resolving `image:<id>` to signed URLs |
| 10 | Playwright: candidate takes an assessment | ✅ | `assessment-taking.spec.ts`: invite, activate, take, autosave survives reload, submit, receipt email, automatic marking, reviewer score; and finalization with the tab closed |

**Left for Phase 1:** run the export against the old database and load the EMLYNK kit; re-run the exit criterion with a Gemini key that has quota.

## Phase 2: Hiring, interviews, mailbox 🟡

Workflows (from imported templates), jobs, applications and evaluations, with pagination. Bulk actions and mailbox replies run as jobs. Pick-a-slot links are revocable.

**Exit:** a real job runs from start to finish. Nothing loops in the browser. The mailbox works with the tab closed. **Met locally** (`hiring.spec.ts`, Mailpit as the mailbox). Still to do: connect the production Zoho mailbox (`ZOHO_*` settings) and run one sync and one reply against it.

| # | Item | State | Notes |
|---|---|---|---|
| 1 | Email templates in `notify` | ✅ | Per-org templates with `{{placeholders}}`, a pure renderer, a staff page, and the kit's `notify` section (renamed from `mailbox` in the export). Kernel, so hiring and interviews can send them without depending on the mailbox. Rich-text bodies are sanitized on save and on send. Imported templates keep their kit id (`kit_ref`) so workflow steps can find them |
| 2 | `hiring`: workflow templates, jobs, applications | ✅ | Templates (and kit import) → a job copies its steps and criteria. Applications move through steps; entering a step publishes `hiring.application_moved`, and the step's template email is queued. Paginated pipeline per step. Bulk moves (over 25) run as a job. `hiring.move_applications` does the move, the timeline and the event in one transaction. The kit import waits (up to 20 rounds) for the kit's notify and assessments parts so steps keep their email template and assessment |
| 3 | `hiring`: evaluations | ✅ | Per evaluator, per step, against the step's criteria. Totals are checked in `domain/evaluation.ts`; RLS limits writes to your own evaluation |
| 4 | Assessment steps | ✅ | `assessments` subscribes to `hiring.application_moved`, invites the candidate and sends the step's template with `{{assessment_link}}` (or the portal invitation). It publishes `assessments.candidate_invited`, which hiring writes on the timeline. Assessments can't depend on hiring (hiring optionally depends on assessments), so they talk through events |
| 5 | `interviews` | ✅ | Slots (back to back, in the org's time zone) with a panel; guides come from the step. An application entering an interview step gets an interview and a personal pick-a-time link (`platform.access_tokens`, used up on booking, revoked on cancel) at `/c/<org>/interviews/<token>`. `interviews.book_slot` locks the slot, and a partial unique index makes double booking impossible. `.ics` REQUEST/CANCEL with a stable UID and rising SEQUENCE (email attachments added to `notify_email`). Postpone, cancel, completed, no-show. Panel members see their own interviews without the view permission. Timeline entries go to hiring through `interviews.updated` |
| 6 | `mailbox` | 🟡 | A provider interface (`server/system/providers`: Mailpit locally, Zoho in production from `ZOHO_*` settings). pg_cron queues one `mailbox_sync` per enabled mailbox every five minutes (`private.queue_mailbox_syncs`), or "Check now". Bodies are sanitized on sync, and redeliveries are skipped by `(account_id, provider_id)`. Screening shortlists senders into a job (new people become candidates), rejects (optionally with a template reply) or archives. Replies go through `mailbox.outbox` and the `mailbox_send` queue, spread to each mailbox's `send_per_minute`. pgTAP `90_mailbox_tenancy`. **The Zoho provider was written from Zoho's API docs and has not run against a live account** |
| 7 | Playwright: a job from start to finish; the mailbox with the tab closed | ✅ | `hiring.spec.ts`. Job: workflow → job → candidate → evaluation → slots → the candidate books from the emailed link (portal, no sign-in) → `.ics` confirmation → completed → offer → hired, with the timeline checked. Mailbox: emails dropped into Mailpit, synced by the worker after the tab is closed, one shortlisted into a job, one answered; the reply is sent by the worker with no tab open |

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
