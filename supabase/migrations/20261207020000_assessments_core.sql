-- =============================================================================
-- assessments: build an assessment as a draft, publish immutable versions.
--
-- The draft is one JSON document (tasks, questions, rubric, links, files),
-- validated by @emlynk/assessments/domain and saved whole with an optimistic
-- `revision`. Publishing freezes it into assessments.versions; attempts (next
-- migration) point at a version, so later edits never change what a
-- candidate took or how it is scored.
-- =============================================================================

create schema if not exists assessments;
revoke all on schema assessments from public;
grant usage on schema assessments to authenticated, service_role;
alter default privileges for role postgres in schema assessments grant select, insert, update, delete on tables to authenticated;
alter default privileges for role postgres in schema assessments grant all on tables to service_role;
alter default privileges for role postgres in schema assessments grant usage, select on sequences to authenticated, service_role;
alter default privileges for role postgres in schema assessments revoke execute on functions from public;
alter default privileges for role postgres in schema assessments grant execute on functions to service_role;
comment on schema assessments is 'Assessments: build, publish, take and score.';

create table assessments.assessments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  -- draft: not opened yet; live: candidates can be invited and take it; offline: closed.
  -- Publishing and going live are separate steps (as in v1).
  status text not null default 'draft' check (status in ('draft', 'live', 'offline')),
  ai_enabled boolean not null default true,
  opens_at timestamptz,
  closes_at timestamptz,
  draft jsonb not null default '{}'::jsonb check (jsonb_typeof(draft) = 'object'),
  revision integer not null default 1 check (revision > 0),
  current_version_id uuid,
  published_revision integer,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, slug),
  check (closes_at is null or opens_at is null or closes_at > opens_at),
  -- Only a published assessment can be live or offline.
  check (status = 'draft' or current_version_id is not null)
);
create index assessments_org_updated_idx on assessments.assessments (organization_id, updated_at desc, id desc);
create index assessments_current_version_idx on assessments.assessments (current_version_id);
create index assessments_created_by_idx on assessments.assessments (created_by);
create index assessments_updated_by_idx on assessments.assessments (updated_by);

create trigger assessments_updated_at before update on assessments.assessments
  for each row execute function private.set_updated_at();

create table assessments.versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  assessment_id uuid not null references assessments.assessments (id) on delete cascade,
  number integer not null check (number > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  published_by uuid references auth.users (id) on delete set null,
  published_at timestamptz not null default now(),
  unique (assessment_id, number)
);
create index versions_org_published_idx on assessments.versions (organization_id, published_at desc);
create index versions_published_by_idx on assessments.versions (published_by);

alter table assessments.assessments
  add constraint assessments_current_version_fkey foreign key (current_version_id) references assessments.versions (id) on delete set null;

alter table assessments.assessments enable row level security;
alter table assessments.versions enable row level security;

create policy assessments_read on assessments.assessments for select to authenticated
  using (organization_id in (select private.orgs_where('assessments.assessments.view')));
create policy assessments_insert on assessments.assessments for insert to authenticated
  with check (organization_id in (select private.orgs_where('assessments.assessments.manage')) and created_by = (select auth.uid()));
create policy assessments_update on assessments.assessments for update to authenticated
  using (organization_id in (select private.orgs_where('assessments.assessments.manage')))
  with check (organization_id in (select private.orgs_where('assessments.assessments.manage')));
create policy assessments_delete on assessments.assessments for delete to authenticated
  using (organization_id in (select private.orgs_where('assessments.assessments.manage')) and current_version_id is null);

-- Versions are written only by publish_version() and never changed.
create policy versions_read on assessments.versions for select to authenticated
  using (organization_id in (select private.orgs_where('assessments.assessments.view')));
create policy versions_insert on assessments.versions for insert to authenticated
  with check (organization_id in (select private.orgs_where('assessments.assessments.manage')) and published_by = (select auth.uid()));
revoke update, delete on assessments.versions from authenticated;

-- current_version_id may only point at one of the assessment's own versions.
create function private.guard_assessment_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.current_version_id is not null and new.current_version_id is distinct from old.current_version_id
     and not exists (select 1 from assessments.versions v where v.id = new.current_version_id and v.assessment_id = new.id) then
    raise exception 'That version belongs to another assessment.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_assessment_version() from public;
create trigger assessments_guard_version before update of current_version_id on assessments.assessments
  for each row execute function private.guard_assessment_version();

/**
 * Freezes the draft the caller validated into the next version, if the draft
 * is still at p_revision (else 40001: someone saved in between). Runs as the
 * caller, so RLS decides who may publish.
 */
create function assessments.publish_version(p_assessment_id uuid, p_revision integer, p_snapshot jsonb)
returns table (version_id uuid, version_number integer)
language plpgsql security invoker set search_path = '' as $$
declare
  v_org uuid;
  v_revision integer;
  v_number integer;
  v_id uuid;
begin
  select a.organization_id, a.revision into v_org, v_revision
  from assessments.assessments a where a.id = p_assessment_id for update;
  if not found then
    raise exception 'Assessment not found.' using errcode = 'P0002';
  end if;
  if v_revision <> p_revision then
    raise exception 'The draft changed since it was checked. Try again.' using errcode = '40001';
  end if;

  select coalesce(max(v.number), 0) + 1 into v_number from assessments.versions v where v.assessment_id = p_assessment_id;
  insert into assessments.versions (organization_id, assessment_id, number, snapshot, published_by)
  values (v_org, p_assessment_id, v_number, p_snapshot, (select auth.uid()))
  returning id into v_id;

  update assessments.assessments
  set current_version_id = v_id,
      published_revision = p_revision,
      updated_by = (select auth.uid())
  where id = p_assessment_id;

  return query select v_id, v_number;
end;
$$;
revoke all on function assessments.publish_version(uuid, integer, jsonb) from public, anon;
grant execute on function assessments.publish_version(uuid, integer, jsonb) to authenticated;
