-- =============================================================================
-- notify: in-app notifications. Rows are written by services and workers with
-- the service role (via the notify module's system code); recipients read and
-- mark them read. Email is a queue (notify_email), created in the jobs migration.
-- =============================================================================

create table notify.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z]+\.[a-z_]+$'),
  title text not null check (length(title) between 1 and 200),
  body text not null default '' check (length(body) <= 2000),
  -- Path inside the staff app, relative to the org root (e.g. "leave/requests/…").
  link text check (link is null or (link !~ '^[a-z]+://' and link !~ '^//')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_recipient_idx on notify.notifications (recipient_id, organization_id, created_at desc);
create index notifications_unread_idx on notify.notifications (recipient_id, organization_id) where read_at is null;
create index notifications_org_idx on notify.notifications (organization_id, created_at);

alter table notify.notifications enable row level security;

create policy notifications_own_read on notify.notifications for select to authenticated
  using (recipient_id = (select auth.uid()) and organization_id in (select private.my_org_ids()));
create policy notifications_own_mark_read on notify.notifications for update to authenticated
  using (recipient_id = (select auth.uid()) and organization_id in (select private.my_org_ids()))
  with check (recipient_id = (select auth.uid()));

revoke insert, delete, update on notify.notifications from authenticated;
grant update (read_at) on notify.notifications to authenticated;
