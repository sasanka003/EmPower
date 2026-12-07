-- =============================================================================
-- platform: tenants, the module catalogue and per-org entitlements.
-- Policies that depend on membership live in the identity migration, which
-- defines the membership helpers.
-- =============================================================================

create table platform.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 2 and 40)
    -- Top-level staff routes that an org slug would shadow.
    check (slug not in ('api', 'auth', 'login', 'logout', 'c', 'select', 'console', 'admin', 'static', 'assets')),
  name text not null check (length(btrim(name)) between 1 and 120),
  status text not null default 'active' check (status in ('active', 'suspended')),
  plan text not null default 'standard' check (plan ~ '^[a-z_]{2,30}$'),
  country text not null default 'LK' check (country ~ '^[A-Z]{2}$'),
  time_zone text not null default 'Asia/Colombo' check (length(time_zone) between 1 and 64),
  locale text not null default 'en-GB' check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  -- { "logoUrl", "logoOnDarkUrl", "primary", "accent", "emailFooter" } — validated by the app.
  brand jsonb not null default '{}'::jsonb check (jsonb_typeof(brand) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger organizations_updated_at before update on platform.organizations
  for each row execute function private.set_updated_at();

-- The module catalogue mirrors the code registry (pnpm catalogue:sync).
create table platform.modules (
  key text primary key check (key ~ '^[a-z]{2,20}$'),
  name text not null,
  description text not null default '',
  tier text not null check (tier in ('kernel', 'optional')),
  -- Required (non-optional) dependencies only.
  depends_on text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table platform.permission_catalogue (
  key text primary key check (key ~ '^[a-z]+(\.[a-z_]+){2}$'),
  module_key text not null references platform.modules (key) on delete cascade,
  label text not null,
  description text not null default '',
  implies text[] not null default '{}',
  position integer not null
);
create index permission_catalogue_module_idx on platform.permission_catalogue (module_key, position);

-- Which optional modules each org has. Kernel modules need no row.
create table platform.org_modules (
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  module_key text not null references platform.modules (key) on delete cascade,
  enabled boolean not null default true,
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  primary key (organization_id, module_key)
);
create index org_modules_module_idx on platform.org_modules (module_key);
create index org_modules_updated_by_idx on platform.org_modules (updated_by);
create trigger org_modules_updated_at before update on platform.org_modules
  for each row execute function private.set_updated_at();

-- People who run the console. Granted by hand (SQL), never from the app.
create table platform.operators (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Custom candidate-portal domains (e.g. candidate.emlynk.com → emlynk).
create table platform.org_domains (
  domain text primary key check (domain = lower(domain) and domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index org_domains_org_idx on platform.org_domains (organization_id);

-- Opaque, revocable link tokens (sign a document, fill a form, pick a slot).
-- Only the SHA-256 of the token is stored. Service role only.
create table platform.access_tokens (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  purpose text not null check (purpose ~ '^[a-z]+\.[a-z_]+$'),
  subject_id uuid not null,
  token_hash bytea not null unique check (length(token_hash) = 32),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index access_tokens_subject_idx on platform.access_tokens (organization_id, purpose, subject_id);
create index access_tokens_created_by_idx on platform.access_tokens (created_by);

alter table platform.organizations enable row level security;
alter table platform.modules enable row level security;
alter table platform.permission_catalogue enable row level security;
alter table platform.org_modules enable row level security;
alter table platform.operators enable row level security;
alter table platform.org_domains enable row level security;
alter table platform.access_tokens enable row level security;

-- The catalogue is not sensitive: every signed-in user may read it.
create policy modules_read on platform.modules for select to authenticated using (true);
create policy permission_catalogue_read on platform.permission_catalogue for select to authenticated using (true);
create policy operators_self on platform.operators for select to authenticated using (user_id = (select auth.uid()));

-- Only the console (service role) changes these; org admins may edit a few org columns.
revoke insert, update, delete on platform.modules, platform.permission_catalogue, platform.operators,
  platform.org_domains, platform.access_tokens, platform.org_modules from authenticated;
revoke select on platform.access_tokens, platform.org_domains from authenticated;
revoke insert, delete, update on platform.organizations from authenticated;
grant update (name, time_zone, locale, brand) on platform.organizations to authenticated;
