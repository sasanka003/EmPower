-- =============================================================================
-- identity: who belongs to which organization, with which role.
--
-- Authorization model
--   * A role holds permission keys from platform.permission_catalogue, or the
--     wildcard '*' (Owner, Admin) which also covers modules added later.
--   * Effective permissions = role permissions ∩ permissions of modules the
--     org has enabled (kernel modules are always enabled). So switching a
--     module off removes its access everywhere, RLS included.
--   * RLS policies use `organization_id in (select private.orgs_where('<perm>'))`.
--     The helper returns the orgs where the caller holds the permission; as an
--     uncorrelated subquery it runs once per statement, not once per row.
-- =============================================================================

create table identity.roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  key text not null check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  name text not null check (length(btrim(name)) between 1 and 60),
  description text not null default '' check (length(description) <= 500),
  permissions text[] not null default '{}',
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, key),
  unique (organization_id, id)
);
create trigger roles_updated_at before update on identity.roles
  for each row execute function private.set_updated_at();

create table identity.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role_id uuid not null,
  status text not null default 'invited' check (status in ('invited', 'active', 'disabled')),
  email extensions.citext not null,
  full_name text not null default '' check (length(full_name) <= 120),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id),
  -- A membership's role always belongs to the same organization.
  foreign key (organization_id, role_id) references identity.roles (organization_id, id)
);
create index memberships_user_idx on identity.memberships (user_id, status);
create index memberships_role_idx on identity.memberships (organization_id, role_id);
create index memberships_invited_by_idx on identity.memberships (invited_by);
create trigger memberships_updated_at before update on identity.memberships
  for each row execute function private.set_updated_at();

create table identity.audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (action ~ '^[a-z]+\.[a-z_.]+$'),
  entity text not null,
  entity_id text,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_org_time_idx on identity.audit_log (organization_id, created_at desc);
create index audit_log_actor_idx on identity.audit_log (actor_id);

-- =============================================================================
-- Helpers (private, security definer, fixed search_path)
-- =============================================================================

-- Modules switched on for an org: kernel modules plus enabled optional ones.
create function private.org_module_enabled(p_org uuid, p_module text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from platform.modules mo
    where mo.key = p_module
      and (mo.tier = 'kernel' or exists (
        select 1 from platform.org_modules om
        where om.organization_id = p_org and om.module_key = mo.key and om.enabled))
  );
$$;

create function private.effective_permissions(p_org uuid, p_user uuid) returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(pc.key order by pc.position), '{}')
  from identity.memberships m
  join identity.roles r on r.id = m.role_id
  join platform.organizations o on o.id = m.organization_id and o.status = 'active'
  join platform.permission_catalogue pc on ('*' = any (r.permissions) or pc.key = any (r.permissions))
  where m.organization_id = p_org
    and m.user_id = p_user
    and m.status = 'active'
    and private.org_module_enabled(p_org, pc.module_key);
$$;

-- Orgs where the caller is an active member (org itself active).
create function private.my_org_ids() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.organization_id
  from identity.memberships m
  join platform.organizations o on o.id = m.organization_id and o.status = 'active'
  where m.user_id = (select auth.uid()) and m.status = 'active';
$$;

-- Orgs where the caller holds a permission (module enabled, role grants it).
create function private.orgs_where(p_permission text) returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.organization_id
  from identity.memberships m
  join identity.roles r on r.id = m.role_id
  join platform.organizations o on o.id = m.organization_id and o.status = 'active'
  join platform.permission_catalogue pc on pc.key = p_permission
  where m.user_id = (select auth.uid())
    and m.status = 'active'
    and ('*' = any (r.permissions) or p_permission = any (r.permissions))
    and private.org_module_enabled(m.organization_id, pc.module_key);
$$;

-- Orgs where the caller is a member and the module is on (for data every member may read).
create function private.member_orgs_with_module(p_module text) returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select org
  from private.my_org_ids() as org
  where private.org_module_enabled(org, p_module);
$$;

grant execute on function
  private.org_module_enabled(uuid, text),
  private.effective_permissions(uuid, uuid),
  private.my_org_ids(),
  private.orgs_where(text),
  private.member_orgs_with_module(text)
to authenticated, service_role;

-- =============================================================================
-- Guards: the rules no client can bypass (the app checks them too, for messages)
-- =============================================================================

-- Roles: system roles are fixed; keys must be in the catalogue; and nobody can
-- put a permission into a role that they don't hold themselves.
create function private.guard_role_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_mine text[];
  v_unknown text[];
begin
  if tg_op in ('UPDATE', 'DELETE') and old.is_system and v_actor is not null then
    raise exception 'System roles can''t be changed.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;

  if tg_op = 'UPDATE' and (new.organization_id <> old.organization_id or new.key <> old.key or new.is_system <> old.is_system) then
    raise exception 'A role''s organization, key and system flag can''t change.' using errcode = '42501';
  end if;

  if '*' = any (new.permissions) then
    if v_actor is not null or not new.is_system then
      raise exception 'Only system roles hold every permission.' using errcode = '42501';
    end if;
    new.permissions := array['*'];
    return new;
  end if;

  select array_agg(p) into v_unknown
  from unnest(new.permissions) p
  where not exists (select 1 from platform.permission_catalogue pc where pc.key = p);
  if v_unknown is not null then
    raise exception 'Unknown permissions: %', array_to_string(v_unknown, ', ') using errcode = '22023';
  end if;

  -- Store a clean, ordered set.
  select coalesce(array_agg(pc.key order by pc.position), '{}') into new.permissions
  from platform.permission_catalogue pc where pc.key = any (new.permissions);

  if v_actor is not null then
    v_mine := private.effective_permissions(new.organization_id, v_actor);
    if not (new.permissions <@ v_mine) then
      raise exception 'You can only give a role permissions you have yourself.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger roles_guard before insert or update or delete on identity.roles
  for each row execute function private.guard_role_change();

-- Memberships: exactly one Owner; nobody edits their own access; only the
-- Owner manages Admins; and you can only give a role whose permissions you hold.
create function private.guard_membership_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_new_role identity.roles;
  v_old_role identity.roles;
  v_actor_is_owner boolean;
begin
  select * into v_new_role from identity.roles where id = new.role_id;
  if tg_op = 'UPDATE' then
    select * into v_old_role from identity.roles where id = old.role_id;
    if new.organization_id <> old.organization_id or new.user_id <> old.user_id then
      raise exception 'A membership can''t move to another user or organization.' using errcode = '42501';
    end if;
  end if;

  -- One Owner per org, whoever is making the change (service role included).
  if v_new_role.key = 'owner' and new.status <> 'disabled' then
    perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text, 0));
    if exists (
      select 1 from identity.memberships m join identity.roles r on r.id = m.role_id
      where m.organization_id = new.organization_id and r.key = 'owner' and m.status <> 'disabled' and m.id <> new.id
    ) then
      raise exception 'An organization has exactly one Owner. Transfer ownership instead.' using errcode = '23505';
    end if;
  end if;

  -- Service role (console, workers), or a security-definer function in this
  -- schema that has already enforced its own rules (transfer_ownership).
  if v_actor is null or current_setting('app.trusted_change', true) = 'on' then
    return new;
  end if;

  if new.user_id = v_actor then
    if tg_op = 'INSERT' or new.role_id <> old.role_id or new.status <> old.status then
      raise exception 'You can''t change your own access.' using errcode = '42501';
    end if;
    return new;
  end if;

  select exists (
    select 1 from identity.memberships m join identity.roles r on r.id = m.role_id
    where m.organization_id = new.organization_id and m.user_id = v_actor and m.status = 'active' and r.key = 'owner'
  ) into v_actor_is_owner;

  if v_new_role.key = 'owner' or (tg_op = 'UPDATE' and v_old_role.key = 'owner') then
    raise exception 'The Owner can only change through an ownership transfer.' using errcode = '42501';
  end if;

  if (v_new_role.key = 'admin' or (tg_op = 'UPDATE' and v_old_role.key = 'admin')) and not v_actor_is_owner then
    raise exception 'Only the Owner adds, changes or removes Admins.' using errcode = '42501';
  end if;

  if not ('*' = any (v_new_role.permissions))
     and not (v_new_role.permissions <@ private.effective_permissions(new.organization_id, v_actor)) then
    raise exception 'You can only give a role whose permissions you have yourself.' using errcode = '42501';
  end if;

  return new;
end;
$$;
create trigger memberships_guard before insert or update on identity.memberships
  for each row execute function private.guard_membership_change();

-- =============================================================================
-- RLS
-- =============================================================================
alter table identity.roles enable row level security;
alter table identity.memberships enable row level security;
alter table identity.audit_log enable row level security;

create policy roles_member_read on identity.roles for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy roles_manage_insert on identity.roles for insert to authenticated
  with check (organization_id in (select private.orgs_where('identity.roles.manage')) and not is_system);
create policy roles_manage_update on identity.roles for update to authenticated
  using (organization_id in (select private.orgs_where('identity.roles.manage')))
  with check (organization_id in (select private.orgs_where('identity.roles.manage')));
create policy roles_manage_delete on identity.roles for delete to authenticated
  using (organization_id in (select private.orgs_where('identity.roles.manage')) and not is_system);

-- Everyone in an org can see who else is in it (names for pickers, panels, managers).
create policy memberships_member_read on identity.memberships for select to authenticated
  using (organization_id in (select private.my_org_ids()) or user_id = (select auth.uid()));
create policy memberships_team_insert on identity.memberships for insert to authenticated
  with check (organization_id in (select private.orgs_where('identity.team.manage')) and status = 'invited');
create policy memberships_team_update on identity.memberships for update to authenticated
  using (organization_id in (select private.orgs_where('identity.team.manage')))
  with check (organization_id in (select private.orgs_where('identity.team.manage')));
revoke delete on identity.memberships from authenticated; -- deactivate, never delete
revoke update on identity.memberships from authenticated;
grant update (role_id, status, full_name) on identity.memberships to authenticated;

create policy audit_read on identity.audit_log for select to authenticated
  using (organization_id in (select private.orgs_where('identity.audit.view')));
create policy audit_write on identity.audit_log for insert to authenticated
  with check (organization_id in (select private.my_org_ids()) and actor_id = (select auth.uid()));
revoke update, delete on identity.audit_log from authenticated;

-- Platform tables whose read rules depend on membership.
create policy organizations_member_read on platform.organizations for select to authenticated
  using (id in (select private.my_org_ids()));
create policy organizations_settings_update on platform.organizations for update to authenticated
  using (id in (select private.orgs_where('platform.settings.manage')))
  with check (id in (select private.orgs_where('platform.settings.manage')));
create policy org_modules_member_read on platform.org_modules for select to authenticated
  using (organization_id in (select private.my_org_ids()));

-- =============================================================================
-- API functions
-- =============================================================================

-- The whole per-request auth context in one round trip. Accepts an org slug
-- (web) or id (mobile/API). Returns null when the caller isn't an active member.
create function identity.auth_context(p_org text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'org', jsonb_build_object(
      'id', o.id, 'slug', o.slug, 'name', o.name, 'plan', o.plan, 'country', o.country,
      'timeZone', o.time_zone, 'locale', o.locale, 'brand', o.brand),
    'membership', jsonb_build_object(
      'id', m.id, 'roleId', r.id, 'roleKey', r.key, 'roleName', r.name,
      'fullName', m.full_name, 'email', m.email::text),
    'permissions', to_jsonb(private.effective_permissions(o.id, m.user_id)),
    'modules', (
      select to_jsonb(coalesce(array_agg(mo.key order by mo.key), '{}'))
      from platform.modules mo where private.org_module_enabled(o.id, mo.key))
  )
  from platform.organizations o
  join identity.memberships m on m.organization_id = o.id and m.user_id = (select auth.uid()) and m.status = 'active'
  join identity.roles r on r.id = m.role_id
  where o.status = 'active'
    and (o.slug = lower(p_org) or o.id::text = lower(p_org));
$$;

-- The org picker after sign-in.
create function identity.my_orgs()
returns table (id uuid, slug text, name text, role_name text)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.slug, o.name, r.name
  from identity.memberships m
  join platform.organizations o on o.id = m.organization_id and o.status = 'active'
  join identity.roles r on r.id = m.role_id
  where m.user_id = (select auth.uid()) and m.status = 'active'
  order by o.name;
$$;

-- Called after the first sign-in (invite accepted): invited → active.
create function identity.accept_invites() returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  update identity.memberships set status = 'active'
  where user_id = (select auth.uid()) and status = 'invited';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Hands the Owner role to another active member; the old Owner becomes an Admin.
create function identity.transfer_ownership(p_org uuid, p_to_membership uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner_role uuid;
  v_admin_role uuid;
  v_from uuid;
begin
  select id into v_owner_role from identity.roles where organization_id = p_org and key = 'owner';
  select id into v_admin_role from identity.roles where organization_id = p_org and key = 'admin';
  select id into v_from from identity.memberships
  where organization_id = p_org and user_id = (select auth.uid()) and role_id = v_owner_role and status = 'active';
  if v_from is null then
    raise exception 'Only the Owner can hand over ownership.' using errcode = '42501';
  end if;
  if not exists (select 1 from identity.memberships where id = p_to_membership and organization_id = p_org and status = 'active') then
    raise exception 'Choose an active member of this organization.' using errcode = '22023';
  end if;

  -- This function is the guard for this change; the flag lasts until the
  -- transaction ends and can't be set by clients (no SQL access via the API).
  perform set_config('app.trusted_change', 'on', true);
  update identity.memberships set role_id = v_admin_role where id = v_from;
  update identity.memberships set role_id = v_owner_role where id = p_to_membership;
  perform set_config('app.trusted_change', 'off', true);
end;
$$;

grant execute on function
  identity.auth_context(text),
  identity.my_orgs(),
  identity.accept_invites(),
  identity.transfer_ownership(uuid, uuid)
to authenticated;

-- Service role only: find an existing account when inviting someone who
-- already uses EMPOWER in another organization.
create function identity.user_id_by_email(p_email text) returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from auth.users where lower(email) = lower(btrim(p_email)) limit 1;
$$;
revoke execute on function identity.user_id_by_email(text) from authenticated;
