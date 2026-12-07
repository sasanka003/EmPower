# EMPOWER

Hiring and HR for companies, one module at a time. A multi-tenant SaaS by EMLYNK: each organization gets the modules it pays for, under one shared sign-in.

- **apps/web**: the staff app (`app.<domain>/<org>/…`) and candidate portals (`<org>.<portal-domain>`).
- **apps/console**: the setup console for platform operators: create organizations, switch modules on, invite Owners.
- **packages/modules/\***: one package per module (platform, identity, notify today).
- **packages/auth**: the shared auth contract every app and module uses.

## Documentation

| Guide | Read it when |
|---|---|
| [Architecture](docs/architecture.md) | First: how the system fits together, with diagrams |
| [Local setup](docs/local-setup.md) | Setting up a machine to work on EMPOWER |
| [Deploying to Vercel](docs/deployment.md) | Setting up production, CI/CD, staging, rollbacks |
| [Adding a module](docs/adding-a-module.md) | Building a new feature area |
| [Decision records](docs/adr/README.md) | Wondering why something is the way it is |

## Run it locally

You need Node 24, pnpm 10 and Docker. The full walkthrough, with troubleshooting, is in [docs/local-setup.md](docs/local-setup.md).

```sh
pnpm install
pnpm db:start                 # Supabase on ports 554xx; migrations and seed apply on first start
cp apps/web/.env.example apps/web/.env.local          # then paste the keys from `pnpm exec supabase status`
cp apps/console/.env.example apps/console/.env.local
pnpm dev                      # staff app on http://app.localhost:3000
pnpm dev:console              # console on http://console.localhost:3001
```

Seeded accounts (password `empower-dev-pass`):

| Email | Who |
|---|---|
| `ops@empower.local` | Platform operator (console) |
| `owner@emlynk.local` | Owner of EMLYNK (`/emlynk`) |
| `owner@acme.local` | Owner of Acme (`/acme`), for checking tenant isolation |

Emails (invites, password resets) land in Mailpit at http://127.0.0.1:55424.

## Everyday commands

| Command | What it does |
|---|---|
| `pnpm check` | Lint (with module boundaries), module checks, typecheck, unit tests |
| `pnpm db:reset` | Rebuild the local database from migrations and seed |
| `pnpm db:test` | pgTAP: tenant isolation, guards, and meta-tests (RLS on, foreign keys indexed) |
| `pnpm db:types` | Regenerate `packages/db/src/database.types.ts` after a migration |
| `pnpm catalogue:sync` | Regenerate permission types and the catalogue seed from module manifests |
| `pnpm gen:module` | Scaffold a new module |

CI runs the same steps on every pull request ([ci.yml](.github/workflows/ci.yml)). Merging to `main` runs them again, then migrates the database and deploys both apps to Vercel ([deploy.yml](.github/workflows/deploy.yml), set up with [docs/deployment.md](docs/deployment.md)).
