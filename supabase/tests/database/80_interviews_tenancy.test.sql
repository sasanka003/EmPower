-- interviews: tenant isolation, no double booking, releasing, panel visibility, module gating.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-0000000000a1', 'owner-a@interviews.test'),
  ('a0000000-0000-0000-0000-0000000000a2', 'panel-a@interviews.test'),
  ('b0000000-0000-0000-0000-0000000000b1', 'owner-b@interviews.test');
select platform.create_organization('interviews-a', 'A') as org_a \gset
select platform.create_organization('interviews-b', 'B') as org_b \gset
insert into identity.roles (organization_id, key, name, permissions) values (:'org_a', 'panel', 'Panel', array['hiring.jobs.view']);
insert into identity.memberships (organization_id, user_id, role_id, status, email) values
  (:'org_a', 'a0000000-0000-0000-0000-0000000000a1', (select id from identity.roles where organization_id = :'org_a' and key = 'owner'), 'active', 'owner-a@interviews.test'),
  (:'org_a', 'a0000000-0000-0000-0000-0000000000a2', (select id from identity.roles where organization_id = :'org_a' and key = 'panel'), 'active', 'panel-a@interviews.test'),
  (:'org_b', 'b0000000-0000-0000-0000-0000000000b1', (select id from identity.roles where organization_id = :'org_b' and key = 'owner'), 'active', 'owner-b@interviews.test');
insert into platform.org_modules (organization_id, module_key, enabled)
select o, m, true from unnest(array[:'org_a', :'org_b']::uuid[]) o, unnest(array['talent', 'hiring', 'interviews']) m;

insert into talent.candidates (id, organization_id, first_name, email) values
  ('ca000000-0000-4000-8000-000000000001', :'org_a', 'Ann', 'ann@interviews.test'),
  ('ca000000-0000-4000-8000-000000000002', :'org_a', 'Abe', 'abe@interviews.test');
insert into hiring.jobs (id, organization_id, title) values
  ('1a000000-0000-4000-8000-000000000001', :'org_a', 'Job A'),
  ('1b000000-0000-4000-8000-000000000001', :'org_b', 'Job B');
insert into hiring.job_steps (id, organization_id, job_id, position, name, kind) values
  ('5a000000-0000-4000-8000-000000000001', :'org_a', '1a000000-0000-4000-8000-000000000001', 1, 'Interview', 'interview');
insert into hiring.applications (id, organization_id, job_id, candidate_id, step_id) values
  ('aa000000-0000-4000-8000-000000000001', :'org_a', '1a000000-0000-4000-8000-000000000001', 'ca000000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000001'),
  ('aa000000-0000-4000-8000-000000000002', :'org_a', '1a000000-0000-4000-8000-000000000001', 'ca000000-0000-4000-8000-000000000002', '5a000000-0000-4000-8000-000000000001');
insert into interviews.slots (id, organization_id, job_id, starts_at, ends_at, mode, meeting_url) values
  ('51000000-0000-4000-8000-000000000001', :'org_a', '1a000000-0000-4000-8000-000000000001', now() + interval '2 days', now() + interval '2 days 45 minutes', 'online', 'https://meet.test/a');
insert into interviews.slot_panel (slot_id, organization_id, user_id) values ('51000000-0000-4000-8000-000000000001', :'org_a', 'a0000000-0000-0000-0000-0000000000a2');
insert into interviews.interviews (id, organization_id, application_id, candidate_id, job_id, step_id) values
  ('11000000-0000-4000-8000-000000000001', :'org_a', 'aa000000-0000-4000-8000-000000000001', 'ca000000-0000-4000-8000-000000000001', '1a000000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000001'),
  ('11000000-0000-4000-8000-000000000002', :'org_a', 'aa000000-0000-4000-8000-000000000002', 'ca000000-0000-4000-8000-000000000002', '1a000000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000001');

-- Booking runs as the service role (the candidate's link was checked in the app).
select lives_ok($$select interviews.book_slot('11000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000001')$$, 'a candidate books an open slot');
select throws_ok($$select interviews.book_slot('11000000-0000-4000-8000-000000000002', '51000000-0000-4000-8000-000000000001')$$, '23505', null, 'nobody else can book the same slot');
select is((select count(*)::int from interviews.panel where interview_id = '11000000-0000-4000-8000-000000000001'), 1, 'the slot''s panel joins the interview');
select throws_ok(
  format($$insert into interviews.slots (organization_id, job_id, starts_at, ends_at, mode, meeting_url) values (%L, '1b000000-0000-4000-8000-000000000001', now() + interval '1 day', now() + interval '25 hours', 'online', 'https://x.test')$$, :'org_a'),
  '42501', null, 'a slot can''t be for another organization''s job');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select results_eq($$select id from interviews.interviews$$, array['11000000-0000-4000-8000-000000000001'::uuid], 'a panel member sees only the interview they''re on');
select is((select count(*)::int from interviews.slots), 0, 'but not slots, without the permission');
select throws_ok($$select interviews.release('11000000-0000-4000-8000-000000000001', true)$$, '42501', null, 'nor can they cancel it');

select set_config('request.jwt.claims', '{"sub":"b0000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from interviews.interviews), 0, 'another organization sees none of it');

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is(interviews.release('11000000-0000-4000-8000-000000000001', false), 'scheduled', 'postponing frees the time');
select is((select status from interviews.slots where id = '51000000-0000-4000-8000-000000000001'), 'open', 'and reopens the slot');

reset role;
update platform.org_modules set enabled = false where organization_id = :'org_a' and module_key = 'interviews';
insert into interviews.panel (interview_id, organization_id, user_id) values ('11000000-0000-4000-8000-000000000002', :'org_a', 'a0000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select is((select count(*)::int from interviews.interviews), 0, 'switching interviews off hides them from the panel too');

select * from finish();
rollback;
