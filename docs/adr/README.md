# Architecture decisions

One file per decision. Add a new one rather than rewriting an accepted one; mark the old one superseded.

- [0001: Multi-tenant, with the organization taken from the request](0001-multi-tenant-org-from-request.md)
- [0002: A shared auth package, not an SSO service](0002-shared-auth-package.md)
- [0003: Effective permissions = role ∩ enabled modules, enforced in RLS](0003-permissions-and-entitlements.md)
- [0004: Modules as packages with manifests](0004-modules-as-packages.md)
- [0005: Background jobs on pgmq and pg_cron](0005-background-jobs-in-postgres.md)
- [0006: A fresh database, and carry-over through starter kits](0006-fresh-database-and-starter-kits.md)
