-- =============================================================================
-- files (kernel): one private bucket for every module's files.
--   Layout: org/<orgId>/<module>/<scope…>/<uuid>-<name>
--   Nobody reads the bucket or files.objects directly: there are no policies
--   for authenticated users. Modules authorize a request, then use the service
--   role through @emlynk/files/system (signed upload and download links).
-- =============================================================================

create schema if not exists files;
revoke all on schema files from public;
grant usage on schema files to authenticated, service_role;
alter default privileges for role postgres in schema files grant all on tables to service_role;
alter default privileges for role postgres in schema files grant usage, select on sequences to service_role;
alter default privileges for role postgres in schema files revoke execute on functions from public;
alter default privileges for role postgres in schema files grant execute on functions to service_role;
comment on schema files is 'Kernel: stored files of every module, per organization.';

create table files.objects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  module_key text not null check (module_key ~ '^[a-z]{2,20}$'),
  path text not null unique check (path like 'org/%'),
  file_name text not null check (length(file_name) between 1 and 255),
  mime text not null check (length(mime) between 3 and 255),
  size_bytes bigint not null check (size_bytes >= 0),
  -- pending: a signed upload URL was issued; ready: the upload was checked.
  status text not null default 'pending' check (status in ('pending', 'ready')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  check ((status = 'ready') = (verified_at is not null))
);
create index objects_org_module_idx on files.objects (organization_id, module_key, created_at desc);
create index objects_created_by_idx on files.objects (created_by);

alter table files.objects enable row level security;
-- No policies: service role only.

insert into storage.buckets (id, name, public, file_size_limit)
values ('org-files', 'org-files', false, 52428800)
on conflict (id) do nothing;

select pgmq.create('files_cleanup');

-- The worker only needs waking for messages it can claim now. Delayed messages
-- (upload cleanup, attempt deadlines) wait without a call every minute.
create or replace function private.kick_worker() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'jobs_worker_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'jobs_worker_secret';
  if v_url is null or v_secret is null then
    return; -- not configured (local dev without a tunnel): run the worker by hand
  end if;
  if not exists (select 1 from pgmq.metrics_all() where queue_visible_length > 0) then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('authorization', 'Bearer ' || v_secret, 'content-type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;
