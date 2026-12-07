# ADR 0005: Background jobs on pgmq and pg_cron

Status: accepted (2026-12-06)

## Decision

Queues are pgmq queues in the `jobs` schema. pg_cron calls the worker route (`/api/jobs/run`) every minute through pg_net, with the URL and secret in Vault. Domain events go through a two-stage fan-out: events, then deliveries to each subscriber.

## Consequences

- Email, AI scoring, payslips and finalization run without a browser tab open.
- Enqueueing can happen in the same transaction as the change that caused it.
- No extra infrastructure. If throughput outgrows this, the worker interface (`JobDef`, `EventSubscription`) stays and only the transport changes.

## Alternatives considered

- A hosted queue service (Inngest, QStash, SQS): another vendor and another set of secrets, for volumes Postgres handles easily.
