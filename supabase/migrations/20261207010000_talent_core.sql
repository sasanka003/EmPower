-- =============================================================================
-- talent: candidates of each organization, and their candidate-portal accounts.
--   A candidate belongs to one organization (unique email per org). The same
--   person may be a candidate of several organizations, and staff in another:
--   one Supabase Auth account, linked per organization through auth_user_id.
-- =============================================================================

create schema if not exists talent;
revoke all on schema talent from public;
grant usage on schema talent to authenticated, service_role;
alter default privileges for role postgres in schema talent grant select, insert, update, delete on tables to authenticated;
alter default privileges for role postgres in schema talent grant all on tables to service_role;
alter default privileges for role postgres in schema talent grant usage, select on sequences to authenticated, service_role;
alter default privileges for role postgres in schema talent revoke execute on functions from public;
alter default privileges for role postgres in schema talent grant execute on functions to service_role;
comment on schema talent is 'Talent: candidates and the candidate portal.';

create table talent.candidates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  first_name text not null check (length(btrim(first_name)) between 1 and 100),
  last_name text not null default '' check (length(last_name) <= 100),
  email extensions.citext not null check (length(email) between 3 and 254 and email::text ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  -- E.164, e.g. +94771234567. Optional: imported and emailed candidates may have none.
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),
  source text not null default 'manual' check (source in ('manual', 'assessment', 'application', 'email', 'import')),
  -- Set when the candidate activates their portal account.
  auth_user_id uuid references auth.users (id) on delete set null,
  portal_invited_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, email),
  unique (organization_id, auth_user_id)
);
create index candidates_org_created_idx on talent.candidates (organization_id, created_at desc, id desc);
create index candidates_auth_user_idx on talent.candidates (auth_user_id);
create index candidates_created_by_idx on talent.candidates (created_by);

create trigger candidates_updated_at before update on talent.candidates
  for each row execute function private.set_updated_at();

-- The candidate rows of the signed-in person, in active organizations that use talent.
create function private.my_candidate_ids() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select c.id
  from talent.candidates c
  join platform.organizations o on o.id = c.organization_id and o.status = 'active'
  where c.auth_user_id = (select auth.uid())
    and private.org_module_enabled(c.organization_id, 'talent');
$$;
revoke execute on function private.my_candidate_ids() from public;
grant execute on function private.my_candidate_ids() to authenticated;

alter table talent.candidates enable row level security;

create policy candidates_read on talent.candidates for select to authenticated
  using (organization_id in (select private.orgs_where('talent.candidates.view')));
-- A candidate signed in to the portal reads their own row (nothing else, and no writes).
create policy candidates_read_self on talent.candidates for select to authenticated
  using (id in (select private.my_candidate_ids()));
create policy candidates_insert on talent.candidates for insert to authenticated
  with check (organization_id in (select private.orgs_where('talent.candidates.manage')) and created_by = (select auth.uid()));
create policy candidates_update on talent.candidates for update to authenticated
  using (organization_id in (select private.orgs_where('talent.candidates.manage')))
  with check (organization_id in (select private.orgs_where('talent.candidates.manage')));
create policy candidates_delete on talent.candidates for delete to authenticated
  using (organization_id in (select private.orgs_where('talent.candidates.manage')));

-- Staff can't hand a portal account to a candidate row: only activation (service role) links it.
create function private.guard_candidate_link() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (select auth.role()) = 'authenticated'
     and new.auth_user_id is distinct from (case when tg_op = 'UPDATE' then old.auth_user_id else null end) then
    raise exception 'auth_user_id is set by portal activation only' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger candidates_guard_link before insert or update on talent.candidates
  for each row execute function private.guard_candidate_link();
