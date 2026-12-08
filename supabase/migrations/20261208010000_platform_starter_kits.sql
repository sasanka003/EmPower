-- Starter kits (ADR 0006): reusable configuration carried into an organization.
-- A kit is loaded once by an operator's script (tooling/scripts/kit-load.ts),
-- applied to an organization from the console, and each module imports its own
-- section when it hears platform.starter_kit_applied.

-- Global, like the module catalogue: no organization owns a kit. Service role only.
create table platform.starter_kits (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(key) <= 60),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  format integer not null check (format > 0),
  -- The whole kit document: files list and one section per module key.
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  exported_at timestamptz,
  loaded_at timestamptz not null default now()
);
alter table platform.starter_kits enable row level security;
-- No policies: only the console (service role) reads kits.

-- One row per organization, kit and module: where that module's import stands.
create table platform.kit_imports (
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  kit_id uuid not null references platform.starter_kits (id) on delete cascade,
  module_key text not null references platform.modules (key) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  -- What was added and skipped, e.g. {"added": 3, "skipped": 1, "problems": [...]}.
  summary jsonb not null default '{}'::jsonb check (jsonb_typeof(summary) = 'object'),
  error text check (char_length(error) <= 2000),
  requested_by uuid references auth.users (id) on delete set null,
  requested_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (organization_id, kit_id, module_key)
);
create index kit_imports_kit_idx on platform.kit_imports (kit_id);
create index kit_imports_module_idx on platform.kit_imports (module_key);
create index kit_imports_requested_by_idx on platform.kit_imports (requested_by);
alter table platform.kit_imports enable row level security;
create policy kit_imports_read on platform.kit_imports for select to authenticated
  using (organization_id in (select private.orgs_where('platform.settings.manage')));
revoke all on platform.starter_kits, platform.kit_imports from anon, authenticated;
grant select on platform.kit_imports to authenticated;

/**
 * Applies a kit to an organization: one pending import per module that the
 * kit has a section for and the organization has switched on, then the event
 * that makes each module import. Applying again re-runs them; imports skip
 * what is already there. Returns the modules queued.
 */
create function platform.apply_starter_kit(p_org uuid, p_kit uuid, p_actor uuid) returns text[]
language plpgsql security invoker set search_path = '' as $$
declare
  v_modules text[];
begin
  if not exists (select 1 from platform.starter_kits where id = p_kit) then
    raise exception 'Starter kit not found.' using errcode = 'P0002';
  end if;
  select coalesce(array_agg(m.key order by m.key), '{}')
  into v_modules
  from platform.starter_kits k
  cross join lateral jsonb_object_keys(k.content -> 'sections') as s(key)
  join platform.modules m on m.key = s.key
  where k.id = p_kit
    and (m.tier = 'kernel' or exists (
      select 1 from platform.org_modules om where om.organization_id = p_org and om.module_key = m.key and om.enabled));

  insert into platform.kit_imports (organization_id, kit_id, module_key, requested_by)
  select p_org, p_kit, unnest(v_modules), p_actor
  on conflict (organization_id, kit_id, module_key) do update
    set status = 'pending', summary = '{}'::jsonb, error = null,
        requested_by = excluded.requested_by, requested_at = now(), finished_at = null;

  if cardinality(v_modules) > 0 then
    perform jobs.publish_event('platform.starter_kit_applied', p_org, jsonb_build_object('kitId', p_kit));
  end if;
  return v_modules;
end;
$$;
revoke execute on function platform.apply_starter_kit(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function platform.apply_starter_kit(uuid, uuid, uuid) to service_role;
