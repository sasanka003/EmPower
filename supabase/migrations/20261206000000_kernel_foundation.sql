-- =============================================================================
-- Kernel foundation
--
-- One Postgres schema per module. Every module schema follows the same rules,
-- which the module generator (tooling/generators) writes for new modules:
--   * usage for authenticated + service_role, nothing for anon
--   * table privileges for authenticated, so RLS is the only gate
--   * functions are NOT executable by default; each one grants itself
--
-- `private` holds security-definer helpers that RLS policies call. It is never
-- listed in the API's exposed schemas, so clients can't call them directly.
-- =============================================================================

-- Supabase's global defaults give anon and authenticated every privilege on
-- new objects. Per-schema defaults can only ADD to global ones, so the global
-- defaults for objects our migrations create are tightened first: nothing for
-- anon, and authenticated gets only what each schema below grants.
alter default privileges for role postgres revoke all on tables from anon, authenticated;
alter default privileges for role postgres revoke all on sequences from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public, anon, authenticated;

create extension if not exists citext with schema extensions;

-- private --------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;
alter default privileges for role postgres in schema private revoke execute on functions from public;

create function private.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Module schemas -------------------------------------------------------------
do $$
declare
  s text;
begin
  foreach s in array array['platform', 'identity', 'notify', 'jobs'] loop
    execute format('create schema if not exists %I', s);
    execute format('revoke all on schema %I from public', s);
    execute format('grant usage on schema %I to authenticated, service_role', s);
    execute format('alter default privileges for role postgres in schema %I grant select, insert, update, delete on tables to authenticated', s);
    execute format('alter default privileges for role postgres in schema %I grant all on tables to service_role', s);
    execute format('alter default privileges for role postgres in schema %I grant usage, select on sequences to authenticated, service_role', s);
    execute format('alter default privileges for role postgres in schema %I revoke execute on functions from public', s);
    execute format('alter default privileges for role postgres in schema %I grant execute on functions to service_role', s);
  end loop;
end;
$$;

comment on schema private is 'Security-definer helpers for RLS. Not exposed through the API.';
comment on schema platform is 'Kernel: organizations, module entitlements, permission catalogue, operators, access tokens.';
comment on schema identity is 'Kernel: memberships, roles, audit log, and the per-request auth context.';
comment on schema notify is 'Kernel: in-app notifications; email goes through the notify_email queue.';
comment on schema jobs is 'Kernel: queue wrappers (pgmq) and domain events. Service role only.';
