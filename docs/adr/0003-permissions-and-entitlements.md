# ADR 0003: Effective permissions = role ∩ enabled modules, enforced in RLS

Status: accepted (2026-12-06)

## Decision

Roles hold permission keys, and Owner and Admin hold `*`. A permission only counts if its module is switched on for the organization. The database computes this (`private.effective_permissions`), and RLS policies check it through `private.orgs_where(permission)`.

## Consequences

- Switching a module off removes it from the nav, the pages, the services and the database in one step.
- New modules reach Owners and Admins without editing their roles.
- Permission keys come from module manifests. `pnpm catalogue:sync` generates the TypeScript union and the database catalogue, and CI fails if they drift.
- Guard triggers stop anyone granting a role or permission they don't hold themselves.

## Alternatives considered

- Checking entitlements only in the app: RLS would still let a disabled module's data through, for example from the API.
