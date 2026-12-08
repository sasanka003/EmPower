-- assessments: tenant isolation, publishing, immutable versions, module gating.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'owner-a@assessments.test'),
  ('b0000000-0000-0000-0000-00000000000b', 'owner-b@assessments.test'),
  ('c0000000-0000-0000-0000-00000000000c', 'viewer-a@assessments.test');

select platform.create_organization('assessments-a', 'A') as org_a \gset
select platform.create_organization('assessments-b', 'B') as org_b \gset

insert into identity.roles (organization_id, key, name, permissions)
values (:'org_a', 'viewer', 'Viewer', array['assessments.assessments.view']);

insert into identity.memberships (organization_id, user_id, role_id, status, email) values
  (:'org_a', 'a0000000-0000-0000-0000-00000000000a', (select id from identity.roles where organization_id = :'org_a' and key = 'owner'), 'active', 'owner-a@assessments.test'),
  (:'org_b', 'b0000000-0000-0000-0000-00000000000b', (select id from identity.roles where organization_id = :'org_b' and key = 'owner'), 'active', 'owner-b@assessments.test'),
  (:'org_a', 'c0000000-0000-0000-0000-00000000000c', (select id from identity.roles where organization_id = :'org_a' and key = 'viewer'), 'active', 'viewer-a@assessments.test');

insert into platform.org_modules (organization_id, module_key, enabled) values (:'org_a', 'assessments', true), (:'org_b', 'assessments', true);
insert into assessments.assessments (id, organization_id, title, slug) values
  ('aaaaaaaa-0000-4000-8000-000000000001', :'org_a', 'In A', 'in-a'),
  ('bbbbbbbb-0000-4000-8000-000000000001', :'org_b', 'In B', 'in-b');
-- A version of B's assessment, to try pointing A's at it.
insert into assessments.versions (id, organization_id, assessment_id, number, snapshot)
values ('bbbbbbbb-0000-4000-8000-0000000000f1', :'org_b', 'bbbbbbbb-0000-4000-8000-000000000001', 1, '{}');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select results_eq($$select title from assessments.assessments$$, array['In A'], 'a member sees only their own organization''s assessments');
select throws_ok(
  format($$insert into assessments.assessments (organization_id, title, slug, created_by) values (%L, 'x', 'x', 'a0000000-0000-0000-0000-00000000000a')$$, :'org_b'),
  '42501', null, 'cannot create in another organization');

select results_eq(
  $$select version_number from assessments.publish_version('aaaaaaaa-0000-4000-8000-000000000001', 1, '{"title":"In A"}')$$,
  array[1], 'publishing freezes version 1');
select results_eq(
  $$select status, published_revision from assessments.assessments where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  $$values ('draft'::text, 1)$$, 'publishing does not open the assessment');
select throws_ok(
  $$select * from assessments.publish_version('aaaaaaaa-0000-4000-8000-000000000001', 7, '{}')$$,
  '40001', null, 'a stale draft revision is refused');
select throws_ok(
  $$update assessments.versions set snapshot = '{}'$$,
  '42501', null, 'versions cannot be changed');
select throws_ok(
  $$update assessments.assessments set current_version_id = 'bbbbbbbb-0000-4000-8000-0000000000f1' where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '23514', null, 'cannot point at a version of another assessment');

delete from assessments.assessments where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select isnt_empty($$select 1 from assessments.assessments where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$, 'a published assessment cannot be deleted');

select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
select results_eq($$select count(*)::int from assessments.versions$$, array[1], 'a viewer sees published versions');
select throws_ok(
  $$select * from assessments.publish_version('aaaaaaaa-0000-4000-8000-000000000001', 1, '{}')$$,
  'P0002', null, 'a viewer cannot publish (the row is not theirs to lock)');

reset role;
update platform.org_modules set enabled = false where organization_id = :'org_a' and module_key = 'assessments';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select is_empty($$select 1 from assessments.assessments$$, 'switching the module off hides assessments');
select throws_ok(
  format($$insert into assessments.assessments (organization_id, title, slug, created_by) values (%L, 'x', 'x', 'a0000000-0000-0000-0000-00000000000a')$$, :'org_a'),
  '42501', null, 'and blocks writes');

select * from finish();
rollback;
