-- mailbox: tenant isolation, screening permission, staff can't forge messages, scheduled syncs.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-0000000000a1', 'owner-a@mailbox.test'),
  ('a0000000-0000-0000-0000-0000000000a2', 'reader-a@mailbox.test'),
  ('b0000000-0000-0000-0000-0000000000b1', 'owner-b@mailbox.test');
select platform.create_organization('mailbox-a', 'A') as org_a \gset
select platform.create_organization('mailbox-b', 'B') as org_b \gset
insert into identity.roles (organization_id, key, name, permissions) values (:'org_a', 'reader', 'Reader', array['mailbox.messages.view']);
insert into identity.memberships (organization_id, user_id, role_id, status, email) values
  (:'org_a', 'a0000000-0000-0000-0000-0000000000a1', (select id from identity.roles where organization_id = :'org_a' and key = 'owner'), 'active', 'owner-a@mailbox.test'),
  (:'org_a', 'a0000000-0000-0000-0000-0000000000a2', (select id from identity.roles where organization_id = :'org_a' and key = 'reader'), 'active', 'reader-a@mailbox.test'),
  (:'org_b', 'b0000000-0000-0000-0000-0000000000b1', (select id from identity.roles where organization_id = :'org_b' and key = 'owner'), 'active', 'owner-b@mailbox.test');
insert into platform.org_modules (organization_id, module_key, enabled)
select o, m, true from unnest(array[:'org_a', :'org_b']::uuid[]) o, unnest(array['talent', 'hiring', 'mailbox']) m;

insert into mailbox.accounts (id, organization_id, provider, address) values
  ('ac000000-0000-4000-8000-00000000000a', :'org_a', 'mailpit', 'jobs@a.test'),
  ('ac000000-0000-4000-8000-00000000000b', :'org_b', 'mailpit', 'jobs@b.test');
insert into mailbox.messages (id, organization_id, account_id, provider_id, from_email, subject, received_at) values
  ('e1000000-0000-4000-8000-000000000001', :'org_a', 'ac000000-0000-4000-8000-00000000000a', 'm1', 'jane@x.test', 'CV', now()),
  ('e2000000-0000-4000-8000-000000000001', :'org_b', 'ac000000-0000-4000-8000-00000000000b', 'm1', 'bob@x.test', 'CV', now());
insert into hiring.jobs (id, organization_id, title) values ('1b000000-0000-4000-8000-000000000001', :'org_b', 'Job B');

-- Scheduling: one sync per enabled mailbox, not doubled while one waits. (Counts only this test's mailboxes:
-- pg_cron may have queued the seeded ones.)
create temporary view test_syncs as
  select q.message ->> 'accountId' as account from pgmq.q_mailbox_sync q
  where q.message ->> 'accountId' in ('ac000000-0000-4000-8000-00000000000a', 'ac000000-0000-4000-8000-00000000000b');
select private.queue_mailbox_syncs();
select is((select count(*)::int from test_syncs), 2, 'a sync is queued for each mailbox');
select private.queue_mailbox_syncs();
select is((select count(*)::int from test_syncs), 2, 'and not again while it waits');
update platform.org_modules set enabled = false where organization_id = :'org_b' and module_key = 'mailbox';
select pgmq.purge_queue('mailbox_sync');
select private.queue_mailbox_syncs();
select results_eq($$select account from test_syncs$$, array['ac000000-0000-4000-8000-00000000000a'], 'an organization with the mailbox off isn''t synced');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select results_eq($$select subject from mailbox.messages$$, array['CV'], 'a member sees only their own organization''s mail');
select throws_ok(
  format($$insert into mailbox.messages (organization_id, account_id, provider_id, from_email, received_at) values (%L, 'ac000000-0000-4000-8000-00000000000a', 'forged', 'x@x.test', now())$$, :'org_a'),
  '42501', null, 'staff can''t add mail themselves');
select lives_ok($$update mailbox.messages set status = 'archived' where id = 'e1000000-0000-4000-8000-000000000001'$$, 'a screener can archive');
select throws_ok(
  $$update mailbox.messages set job_id = '1b000000-0000-4000-8000-000000000001' where id = 'e1000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'but not file it under another organization''s job');

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
update mailbox.messages set status = 'rejected' where id = 'e1000000-0000-4000-8000-000000000001';
select is((select status from mailbox.messages where id = 'e1000000-0000-4000-8000-000000000001'), 'archived', 'a reader can''t screen');
select is((select count(*)::int from mailbox.outbox), 0, 'and the outbox is read-only to staff');

select * from finish();
rollback;
