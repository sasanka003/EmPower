-- hiring: tenant isolation, same-organization references, moving, steps, evaluations, module gating.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-0000000000a1', 'owner-a@hiring.test'),
  ('b0000000-0000-0000-0000-0000000000b1', 'owner-b@hiring.test'),
  ('a0000000-0000-0000-0000-0000000000a2', 'viewer-a@hiring.test');
select platform.create_organization('hiring-a', 'A') as org_a \gset
select platform.create_organization('hiring-b', 'B') as org_b \gset
insert into identity.roles (organization_id, key, name, permissions) values (:'org_a', 'panel', 'Panel', array['hiring.jobs.view', 'hiring.applications.evaluate']);
insert into identity.memberships (organization_id, user_id, role_id, status, email) values
  (:'org_a', 'a0000000-0000-0000-0000-0000000000a1', (select id from identity.roles where organization_id = :'org_a' and key = 'owner'), 'active', 'owner-a@hiring.test'),
  (:'org_b', 'b0000000-0000-0000-0000-0000000000b1', (select id from identity.roles where organization_id = :'org_b' and key = 'owner'), 'active', 'owner-b@hiring.test'),
  (:'org_a', 'a0000000-0000-0000-0000-0000000000a2', (select id from identity.roles where organization_id = :'org_a' and key = 'panel'), 'active', 'viewer-a@hiring.test');
insert into platform.org_modules (organization_id, module_key, enabled)
select o, m, true from unnest(array[:'org_a', :'org_b']::uuid[]) o, unnest(array['talent', 'hiring']) m;

insert into talent.candidates (id, organization_id, first_name, email) values
  ('ca000000-0000-4000-8000-000000000001', :'org_a', 'Ann', 'ann@hiring.test'),
  ('cb000000-0000-4000-8000-000000000001', :'org_b', 'Bob', 'bob@hiring.test');
insert into notify.email_templates (id, organization_id, name, subject, body) values ('eb000000-0000-4000-8000-000000000001', :'org_b', 'B', 'S', 'B');
insert into hiring.jobs (id, organization_id, title) values
  ('1a000000-0000-4000-8000-000000000001', :'org_a', 'Job A'),
  ('1b000000-0000-4000-8000-000000000001', :'org_b', 'Job B');
insert into hiring.job_steps (id, organization_id, job_id, position, name, criteria) values
  ('5a000000-0000-4000-8000-000000000001', :'org_a', '1a000000-0000-4000-8000-000000000001', 1, 'Screen', '[{"id":"c1","description":"Clear","marks":10}]'),
  ('5a000000-0000-4000-8000-000000000002', :'org_a', '1a000000-0000-4000-8000-000000000001', 2, 'Interview', '[]');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select results_eq($$select title from hiring.jobs$$, array['Job A'], 'a member sees only their own organization''s jobs');
select throws_ok(format($$insert into hiring.jobs (organization_id, title) values (%L, 'x')$$, :'org_b'), '42501', null, 'and can''t add one to another');
select throws_ok(
  $$update hiring.job_steps set email_template_id = 'eb000000-0000-4000-8000-000000000001' where id = '5a000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'a step can''t send another organization''s email template');
select throws_ok(
  format($$insert into hiring.applications (organization_id, job_id, candidate_id, added_by) values (%L, '1a000000-0000-4000-8000-000000000001', 'cb000000-0000-4000-8000-000000000001', 'a0000000-0000-0000-0000-0000000000a1')$$, :'org_a'),
  '42501', null, 'nor take in another organization''s candidate');

insert into hiring.applications (organization_id, job_id, candidate_id, added_by)
values (:'org_a', '1a000000-0000-4000-8000-000000000001', 'ca000000-0000-4000-8000-000000000001', 'a0000000-0000-0000-0000-0000000000a1')
returning id as app \gset
select is(hiring.move_applications('1a000000-0000-4000-8000-000000000001', array[:'app']::uuid[], '5a000000-0000-4000-8000-000000000001'), 1, 'moving places the application');
select is(hiring.move_applications('1a000000-0000-4000-8000-000000000001', array[:'app']::uuid[], '5a000000-0000-4000-8000-000000000001'), 0, 'moving into the same step again does nothing');
select is((select count(*)::int from hiring.application_events where type = 'moved'), 1, 'the move is on the timeline once');
select results_eq($$select n from hiring.step_counts('1a000000-0000-4000-8000-000000000001') where status = 'active'$$, array[1], 'step counts see it');
select throws_ok(
  $$select hiring.save_job_steps('1a000000-0000-4000-8000-000000000001', '[{"id":"5a000000-0000-4000-8000-000000000002","name":"Interview","kind":"interview"}]')$$,
  '23503', null, 'a step with candidates in it can''t be removed');
select lives_ok(
  $$select hiring.save_job_steps('1a000000-0000-4000-8000-000000000001', '[{"id":"5a000000-0000-4000-8000-000000000002","name":"Interview","kind":"interview"},{"id":"5a000000-0000-4000-8000-000000000001","name":"Screen","kind":"screening"},{"name":"Offer","kind":"offer"}]')$$,
  'steps can be reordered and added');

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select throws_ok(
  format($$select hiring.move_applications('1a000000-0000-4000-8000-000000000001', array[%L]::uuid[], '5a000000-0000-4000-8000-000000000002')$$, :'app'),
  '42501', null, 'a panel member can''t move candidates');
select lives_ok(
  format($$insert into hiring.evaluations (organization_id, application_id, step_id, evaluator_id, total, max_total) values (%L, %L, '5a000000-0000-4000-8000-000000000001', 'a0000000-0000-0000-0000-0000000000a2', 7, 10)$$, :'org_a', :'app'),
  'but can evaluate');
select throws_ok(
  format($$insert into hiring.evaluations (organization_id, application_id, step_id, evaluator_id) values (%L, %L, '5a000000-0000-4000-8000-000000000002', 'a0000000-0000-0000-0000-0000000000a1')$$, :'org_a', :'app'),
  '42501', null, 'only as themselves');

reset role;
update platform.org_modules set enabled = false where organization_id = :'org_a' and module_key = 'hiring';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select count(*)::int from hiring.jobs), 0, 'switching hiring off hides its data');

select * from finish();
rollback;
