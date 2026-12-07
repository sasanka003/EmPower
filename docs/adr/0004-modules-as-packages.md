# ADR 0004: Modules as packages with manifests

Status: accepted (2026-12-06)

## Decision

Each module is a workspace package with the same layout (manifest, domain, server, web) and its own Postgres schema. The registry lists the modules in a build and checks their dependencies at load time.

## Consequences

- Adding a module means running the generator, writing domain, server and web code, then switching it on in the console.
- Lint, `check:modules` and pnpm's strict `node_modules` keep modules from reaching into each other's internals.
- Services take `(ctx, input)` and don't know their transport, so Server Actions now and an HTTP API for mobile later call the same code.

## Alternatives considered

- Feature folders inside one Next.js app: what the old repo did. Its boundaries weren't enforced and the files grew to 900 lines.
