-- =============================================================================
-- mailbox: a hiring inbox (Zoho in production, Mailpit locally) synced by a
-- background job, screened by staff (shortlist into a job, reject, reply),
-- with replies sent through a rate-limited queue. Nothing here needs a
-- browser tab open: pg_cron queues a sync every five minutes.
-- =============================================================================

create schema if not exists mailbox;
revoke all on schema mailbox from public;
grant usage on schema mailbox to authenticated, service_role;
alter default privileges for role postgres in schema mailbox grant all on tables to service_role;
alter default privileges for role postgres in schema mailbox grant usage, select on sequences to authenticated, service_role;
alter default privileges for role postgres in schema mailbox revoke execute on functions from public;
alter default privileges for role postgres in schema mailbox grant execute on functions to service_role;
comment on schema mailbox is 'Mailbox: synced hiring inbox, screening and replies.';

select pgmq.create('mailbox_sync');
select pgmq.create('mailbox_send');

-- One connected mailbox per address. Credentials are deployment settings for
-- now (environment variables per provider); Phase 5 stores them per organization.
create table mailbox.accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  provider text not null check (provider in ('mailpit', 'zoho')),
  address extensions.citext not null check (char_length(address) between 3 and 254 and address::text ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  enabled boolean not null default true,
  -- Most replies a minute, so the provider doesn't throttle or flag the account.
  send_per_minute integer not null default 20 check (send_per_minute between 1 and 120),
  last_synced_at timestamptz,
  -- Newest message time seen, so the next sync asks only for later ones.
  synced_until timestamptz,
  sync_error text check (char_length(sync_error) <= 500),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, address)
);
create index accounts_created_by_idx on mailbox.accounts (created_by);

create table mailbox.messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  account_id uuid not null references mailbox.accounts (id) on delete cascade,
  provider_id text not null check (char_length(provider_id) <= 300),
  -- Whatever else the provider needs to fetch it again (Zoho: folderId).
  provider_ref jsonb not null default '{}'::jsonb check (jsonb_typeof(provider_ref) = 'object'),
  from_email extensions.citext not null check (char_length(from_email) <= 254),
  from_name text not null default '' check (char_length(from_name) <= 300),
  subject text not null default '' check (char_length(subject) <= 1000),
  snippet text not null default '' check (char_length(snippet) <= 500),
  body_text text not null default '' check (char_length(body_text) <= 200000),
  -- Sanitized on sync (packages/email/src/template.ts).
  body_html text check (char_length(body_html) <= 500000),
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  received_at timestamptz not null,
  status text not null default 'new' check (status in ('new', 'shortlisted', 'rejected', 'replied', 'archived')),
  job_id uuid references hiring.jobs (id) on delete set null,
  application_id uuid references hiring.applications (id) on delete set null,
  screened_by uuid references auth.users (id) on delete set null,
  screened_at timestamptz,
  created_at timestamptz not null default now(),
  unique (account_id, provider_id)
);
create index messages_inbox_idx on mailbox.messages (organization_id, status, received_at desc, id desc);
create index messages_org_received_idx on mailbox.messages (organization_id, received_at desc, id desc);
create index messages_job_idx on mailbox.messages (job_id);
create index messages_application_idx on mailbox.messages (application_id);
create index messages_screened_by_idx on mailbox.messages (screened_by);

create table mailbox.outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  account_id uuid not null references mailbox.accounts (id) on delete cascade,
  -- The message this answers, if any.
  message_id uuid references mailbox.messages (id) on delete set null,
  to_email extensions.citext not null check (char_length(to_email) <= 254),
  subject text not null check (char_length(subject) between 1 and 1000),
  html text not null check (char_length(html) <= 500000),
  body_text text not null check (char_length(body_text) <= 200000),
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  attempts integer not null default 0,
  error text check (char_length(error) <= 500),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index outbox_account_sent_idx on mailbox.outbox (account_id, sent_at desc);
create index outbox_org_idx on mailbox.outbox (organization_id, created_at desc);
create index outbox_message_idx on mailbox.outbox (message_id);
create index outbox_created_by_idx on mailbox.outbox (created_by);

-- Same-organization guard for a message's job and application.
create function private.guard_mailbox_refs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.job_id is not null and not exists (select 1 from hiring.jobs j where j.id = new.job_id and j.organization_id = new.organization_id) then
    raise exception 'Job belongs to another organization.' using errcode = '42501';
  end if;
  if new.application_id is not null and not exists (select 1 from hiring.applications a where a.id = new.application_id and a.organization_id = new.organization_id) then
    raise exception 'Application belongs to another organization.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger messages_guard before insert or update of job_id, application_id on mailbox.messages for each row execute function private.guard_mailbox_refs();

alter table mailbox.accounts enable row level security;
alter table mailbox.messages enable row level security;
alter table mailbox.outbox enable row level security;

create policy accounts_read on mailbox.accounts for select to authenticated
  using (organization_id in (select private.orgs_where('mailbox.messages.view')) or organization_id in (select private.orgs_where('mailbox.settings.manage')));
create policy accounts_write on mailbox.accounts for all to authenticated
  using (organization_id in (select private.orgs_where('mailbox.settings.manage')))
  with check (organization_id in (select private.orgs_where('mailbox.settings.manage')));
create policy messages_read on mailbox.messages for select to authenticated
  using (organization_id in (select private.orgs_where('mailbox.messages.view')));
create policy messages_screen on mailbox.messages for update to authenticated
  using (organization_id in (select private.orgs_where('mailbox.messages.screen')))
  with check (organization_id in (select private.orgs_where('mailbox.messages.screen')));
create policy outbox_read on mailbox.outbox for select to authenticated
  using (organization_id in (select private.orgs_where('mailbox.messages.view')));

revoke all on all tables in schema mailbox from anon, authenticated;
grant select on all tables in schema mailbox to authenticated;
grant insert (organization_id, provider, address, enabled, send_per_minute, created_by), update (enabled, send_per_minute), delete on mailbox.accounts to authenticated;
-- Screening changes these only; messages arrive from the sync job, replies go through the outbox (service role).
grant update (status, job_id, application_id, screened_by, screened_at) on mailbox.messages to authenticated;
grant all on all tables in schema mailbox to service_role;

-- Scheduling ---------------------------------------------------------------------------

/** Queues one sync per enabled mailbox that has none waiting. pg_cron runs it every five minutes; the worker picks them up. */
create function private.queue_mailbox_syncs() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_account record;
  v_count integer := 0;
begin
  for v_account in
    select a.id, a.organization_id from mailbox.accounts a
    join platform.organizations o on o.id = a.organization_id and o.status = 'active'
    where a.enabled and private.org_module_enabled(a.organization_id, 'mailbox')
  loop
    if not exists (select 1 from pgmq.q_mailbox_sync q where q.message ->> 'accountId' = v_account.id::text) then
      perform pgmq.send('mailbox_sync', jsonb_build_object('accountId', v_account.id, 'orgId', v_account.organization_id));
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke execute on function private.queue_mailbox_syncs() from public, anon, authenticated;
grant execute on function private.queue_mailbox_syncs() to service_role;

select cron.schedule('mailbox-sync', '*/5 * * * *', 'select private.queue_mailbox_syncs()');
