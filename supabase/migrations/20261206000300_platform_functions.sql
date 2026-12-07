-- =============================================================================
-- platform functions. All service-role only: the console and tooling call them
-- after their own operator checks.
-- =============================================================================

-- Mirrors the code registry into the database (pnpm catalogue:sync / deploy).
--   p_modules:     [{ key, name, description, tier, dependsOn: [required keys] }]
--   p_permissions: [{ key, module, label, description, implies: [], position }]
-- Permissions and modules that no longer exist in code are removed; roles keep
-- the stale key harmlessly (effective permissions join the catalogue).
create function platform.sync_catalogue(p_modules jsonb, p_permissions jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into platform.modules (key, name, description, tier, depends_on, updated_at)
  select m->>'key', m->>'name', coalesce(m->>'description', ''), m->>'tier',
         coalesce(array(select jsonb_array_elements_text(m->'dependsOn')), '{}'), now()
  from jsonb_array_elements(p_modules) m
  on conflict (key) do update set
    name = excluded.name, description = excluded.description, tier = excluded.tier,
    depends_on = excluded.depends_on, updated_at = now();

  delete from platform.permission_catalogue
  where key not in (select p->>'key' from jsonb_array_elements(p_permissions) p);

  insert into platform.permission_catalogue (key, module_key, label, description, implies, position)
  select p->>'key', p->>'module', p->>'label', coalesce(p->>'description', ''),
         coalesce(array(select jsonb_array_elements_text(p->'implies')), '{}'), (p->>'position')::integer
  from jsonb_array_elements(p_permissions) p
  on conflict (key) do update set
    module_key = excluded.module_key, label = excluded.label, description = excluded.description,
    implies = excluded.implies, position = excluded.position;

  delete from platform.modules
  where key not in (select m->>'key' from jsonb_array_elements(p_modules) m);
end;
$$;

-- Creates an organization with its three system roles. The first Owner is
-- invited separately (it needs the Auth admin API).
create function platform.create_organization(
  p_slug text, p_name text, p_country text default 'LK', p_time_zone text default 'Asia/Colombo'
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid;
begin
  insert into platform.organizations (slug, name, country, time_zone)
  values (lower(btrim(p_slug)), btrim(p_name), upper(p_country), p_time_zone)
  returning id into v_org;

  insert into identity.roles (organization_id, key, name, description, permissions, is_system) values
    (v_org, 'owner', 'Owner', 'Everything, plus managing Admins and handing over ownership. There is exactly one Owner.', array['*'], true),
    (v_org, 'admin', 'Admin', 'Everything, including the team and custom roles. Only the Owner adds or removes Admins.', array['*'], true),
    (v_org, 'employee', 'Employee', 'Their own workspace only. Given automatically on hire.', '{}', true);

  return v_org;
end;
$$;

-- Switches an optional module on or off for an org, refusing when a required
-- dependency is off (enable) or an enabled module depends on it (disable).
create function platform.set_org_module(p_org uuid, p_module text, p_enabled boolean, p_actor uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_tier text;
  v_missing text[];
  v_dependents text[];
begin
  select tier into v_tier from platform.modules where key = p_module;
  if v_tier is null then
    raise exception 'Unknown module %', p_module using errcode = '22023';
  end if;
  if v_tier = 'kernel' then
    raise exception 'Kernel modules are always on.' using errcode = '22023';
  end if;

  if p_enabled then
    select array_agg(d) into v_missing
    from platform.modules mo, unnest(mo.depends_on) d
    where mo.key = p_module and not private.org_module_enabled(p_org, d);
    if v_missing is not null then
      raise exception 'Switch on % first.', array_to_string(v_missing, ', ') using errcode = '23503';
    end if;
  else
    select array_agg(mo.key) into v_dependents
    from platform.modules mo
    where p_module = any (mo.depends_on) and mo.tier = 'optional' and private.org_module_enabled(p_org, mo.key);
    if v_dependents is not null then
      raise exception 'Switch off % first.', array_to_string(v_dependents, ', ') using errcode = '23503';
    end if;
  end if;

  insert into platform.org_modules (organization_id, module_key, enabled, updated_by)
  values (p_org, p_module, p_enabled, p_actor)
  on conflict (organization_id, module_key) do update set enabled = excluded.enabled, updated_by = excluded.updated_by;
end;
$$;

revoke execute on function
  platform.sync_catalogue(jsonb, jsonb),
  platform.create_organization(text, text, text, text),
  platform.set_org_module(uuid, text, boolean, uuid)
from authenticated;
