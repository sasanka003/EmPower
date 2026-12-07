-- =============================================================================
-- jobs: background work on Supabase Queues (pgmq) + Supabase Cron (pg_cron/pg_net).
--
--   * Each module declares its queues in its manifest; its migration creates them.
--   * Domain events go to `platform_events`. The worker fans each event out to
--     `platform_deliveries`, one message per subscribing module, so one
--     subscriber failing never re-runs another.
--   * Every minute, cron calls the worker endpoint (/api/jobs/run) — but only
--     when a queue has messages. The URL and secret live in Vault:
--       select vault.create_secret('https://app.example.com/api/jobs/run', 'jobs_worker_url');
--       select vault.create_secret('<JOBS_SECRET>', 'jobs_worker_secret');
-- =============================================================================

create extension if not exists pgmq;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

select pgmq.create('platform_events');
select pgmq.create('platform_deliveries');
select pgmq.create('notify_email');

-- Messages that failed too often, kept for inspection and replay.
create table jobs.dead_letters (
  id bigint generated always as identity primary key,
  queue text not null,
  msg_id bigint not null,
  attempts integer not null,
  message jsonb not null,
  error text not null,
  created_at timestamptz not null default now()
);
create index dead_letters_queue_idx on jobs.dead_letters (queue, created_at desc);
alter table jobs.dead_letters enable row level security;
revoke all on jobs.dead_letters from authenticated;

-- Service-role wrappers ------------------------------------------------------
create function jobs.enqueue(p_queue text, p_message jsonb, p_delay_seconds integer default 0) returns bigint
language sql security definer set search_path = ''
as $$
  select pgmq.send(p_queue, p_message, p_delay_seconds);
$$;

create function jobs.claim(p_queue text, p_quantity integer, p_visibility_seconds integer)
returns table (msg_id bigint, read_ct integer, message jsonb)
language sql security definer set search_path = ''
as $$
  select r.msg_id, r.read_ct, r.message from pgmq.read(p_queue, p_visibility_seconds, p_quantity) r;
$$;

create function jobs.complete(p_queue text, p_msg_id bigint) returns boolean
language sql security definer set search_path = ''
as $$
  select pgmq.delete(p_queue, p_msg_id);
$$;

create function jobs.bury(p_queue text, p_msg_id bigint, p_attempts integer, p_message jsonb, p_error text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into jobs.dead_letters (queue, msg_id, attempts, message, error)
  values (p_queue, p_msg_id, p_attempts, p_message, left(p_error, 4000));
  perform pgmq.delete(p_queue, p_msg_id);
end;
$$;

-- Hides a failed message for a while (exponential backoff chosen by the worker).
create function jobs.retry_later(p_queue text, p_msg_id bigint, p_delay_seconds integer) returns void
language sql security definer set search_path = ''
as $$
  select from pgmq.set_vt(p_queue, p_msg_id, greatest(p_delay_seconds, 1));
$$;

-- Queue depth, for the console's health view.
create function jobs.queue_depths() returns table (queue text, depth bigint, oldest_seconds integer)
language sql security definer set search_path = ''
as $$
  select m.queue_name, m.queue_length, m.oldest_msg_age_sec from pgmq.metrics_all() m order by m.queue_name;
$$;

-- Events ---------------------------------------------------------------------
-- For SQL functions that change data and must publish in the same transaction.
create function private.publish_event(p_type text, p_org uuid, p_payload jsonb) returns bigint
language plpgsql security definer set search_path = ''
as $$
begin
  if p_type !~ '^[a-z]+\.[a-z_]{2,60}$' then
    raise exception 'Bad event type %', p_type using errcode = '22023';
  end if;
  return pgmq.send('platform_events', jsonb_build_object(
    'type', p_type, 'orgId', p_org, 'payload', coalesce(p_payload, '{}'::jsonb),
    'occurredAt', now(), 'actorId', (select auth.uid())));
end;
$$;

-- For services running as the signed-in user: only for orgs they belong to.
create function jobs.publish_event(p_type text, p_org uuid, p_payload jsonb) returns bigint
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and p_org not in (select private.my_org_ids()) then
    raise exception 'Not a member of this organization.' using errcode = '42501';
  end if;
  return private.publish_event(p_type, p_org, p_payload);
end;
$$;

revoke execute on function
  jobs.enqueue(text, jsonb, integer), jobs.claim(text, integer, integer), jobs.complete(text, bigint),
  jobs.bury(text, bigint, integer, jsonb, text), jobs.retry_later(text, bigint, integer), jobs.queue_depths()
from authenticated;
grant execute on function jobs.publish_event(text, uuid, jsonb) to authenticated;

-- Cron: wake the worker -------------------------------------------------------
create function private.kick_worker() returns void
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
  if not exists (select 1 from pgmq.metrics_all() where queue_length > 0) then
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

select cron.schedule('jobs-worker', '* * * * *', 'select private.kick_worker()');
