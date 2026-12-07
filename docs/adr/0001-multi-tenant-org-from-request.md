# ADR 0001: Multi-tenant, with the organization taken from the request

Status: accepted (2026-12-06)

## Decision

EMPOWER is sold to several companies. Organizations live in one database; every tenant table carries `organization_id`.

The active organization comes from the request (the path for staff, the host for candidate portals, the path for the API), not from JWT claims.

## Consequences

- Several tabs can hold different organizations, and links say which org they belong to.
- One person can belong to several organizations with a different role in each, with no token refresh when they switch.
- Every request resolves access with `identity.auth_context(org)`. That is one round trip, cached privately in the browser for a few minutes.

## Alternatives considered

- JWT custom claims: they go stale when roles change and they suit one org per session.
- A database or project per tenant: too much to operate at this size.
