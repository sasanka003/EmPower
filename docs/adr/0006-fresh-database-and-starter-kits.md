# ADR 0006: A fresh database, and carry-over through starter kits

Status: accepted (2026-12-06)

## Decision

v2 starts with an empty database. Only reusable configuration is carried over from the old system, as a starter kit: email styles and templates, preset roles, assessments, workflow templates and document templates. A one-off export script reads the old database, and each module imports its own part.

## Consequences

- No migration of old candidates, employees or history. If that data is needed later, add CSV imports.
- The console can apply the same kit to any new organization.

## Alternatives considered

- Migrating the whole old database: its single-tenant shape, fixed role ids and missing indexes would carry over.
