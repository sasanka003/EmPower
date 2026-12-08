-- platform: starter kits are service-only; applying one queues an import per switched-on module.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-0000000000a1', 'owner-a@kits.test'),
  ('b0000000-0000-0000-0000-0000000000b1', 'owner-b@kits.test');
select platform.create_organization('kits-a', 'A') as org_a \gset
select platform.create_organization('kits-b', 'B') as org_b \gset
insert into platform.org_modules (organization_id, module_key, enabled) values (:'org_a', 'talent', true), (:'org_a', 'assessments', true);
insert into identity.memberships (organization_id, user_id, role_id, status, email) values
  (:'org_a', 'a0000000-0000-0000-0000-0000000000a1', (select id from identity.roles where organization_id = :'org_a' and key = 'owner'), 'active', 'owner-a@kits.test'),
  (:'org_b', 'b0000000-0000-0000-0000-0000000000b1', (select id from identity.roles where organization_id = :'org_b' and key = 'owner'), 'active', 'owner-b@kits.test');

insert into platform.starter_kits (id, key, name, format, content) values
  ('5ee00000-0000-4000-8000-000000000001', 'sample', 'Sample', 1,
   '{"format": 1, "key": "sample", "name": "Sample", "files": [], "sections": {"identity": {"roles": []}, "assessments": {"assessments": []}, "hiring": {}}}');

-- Applying ---------------------------------------------------------------------
set local role service_role;
select is(
  platform.apply_starter_kit(:'org_a', '5ee00000-0000-4000-8000-000000000001', 'a0000000-0000-0000-0000-0000000000a1'),
  array['assessments', 'identity'],
  'applying queues the kit''s sections for modules the org has (hiring isn''t a module yet)');
select is(
  platform.apply_starter_kit(:'org_b', '5ee00000-0000-4000-8000-000000000001', null),
  array['identity'],
  'an org without assessments switched on only gets kernel sections');
select throws_ok(
  format('select platform.apply_starter_kit(%L, %L, null)', :'org_a', '5ee00000-0000-4000-8000-0000000000ff'),
  'P0002', 'Starter kit not found.', 'an unknown kit is not found');

update platform.kit_imports set status = 'done', summary = '{"added": 2}', finished_at = now()
where organization_id = :'org_a' and module_key = 'identity';
select platform.apply_starter_kit(:'org_a', '5ee00000-0000-4000-8000-000000000001', null);
select is(
  (select status || '/' || summary::text from platform.kit_imports where organization_id = :'org_a' and module_key = 'identity'),
  'pending/{}',
  'applying again resets each module to pending');
select is((select count(*)::int from platform.kit_imports where kit_id = '5ee00000-0000-4000-8000-000000000001'), 3, 'one row per org, kit and module');
reset role;

select is(
  (select count(*)::int from pgmq.q_platform_events where message -> 'payload' ->> 'kitId' = '5ee00000-0000-4000-8000-000000000001'),
  3, 'each apply publishes platform.starter_kit_applied');
select is(
  (select distinct message ->> 'type' from pgmq.q_platform_events where message -> 'payload' ->> 'kitId' = '5ee00000-0000-4000-8000-000000000001'),
  'platform.starter_kit_applied', 'the event names the kit');

-- Who sees what ------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select throws_ok('select id from platform.starter_kits', '42501', null, 'staff can''t read kits');
select is((select count(*)::int from platform.kit_imports), 2, 'an owner sees their own org''s imports');
select is((select count(*)::int from platform.kit_imports where organization_id = :'org_b'), 0, 'and not another org''s');
select throws_ok(
  format('select platform.apply_starter_kit(%L, %L, null)', :'org_a', '5ee00000-0000-4000-8000-000000000001'),
  '42501', null, 'staff can''t apply a kit themselves');
select throws_ok(
  format('update platform.kit_imports set status = %L', 'done'),
  '42501', null, 'staff can''t change an import''s status');

select * from finish();
rollback;
