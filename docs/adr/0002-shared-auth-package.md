# ADR 0002: A shared auth package, not an SSO service

Status: accepted (2026-12-06)

## Decision

Every app and module uses `@emlynk/auth` with one Supabase Auth user pool. The package's root entry has no server or Next.js imports, so the mobile app can share types and permission checks.

## Consequences

- New modules get auth for free: `AuthContext`, guards and `defineAction`.
- There is no extra service to run, and no token exchange between services.
- If a separate product ever needs the same accounts, it can use the same Supabase project and this package.

## Alternatives considered

- A standalone SSO/OIDC service: more moving parts than one product needs.
- Per-app auth code: what the old repo did; it duplicated guards across about 100 files.
