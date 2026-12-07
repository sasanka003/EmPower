-- Tenant isolation, module gating and the anti-escalation guards.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Catalogue: the kernel plus a fake optional module and one that depends on it.
select platform.sync_catalogue(
  '[{"key":"platform","name":"Platform","tier":"kernel","dependsOn":[]},
    {"key":"identity","name":"Identity","tier":"kernel","dependsOn":["platform"]},
    {"key":"notify","name":"Notify","tier":"kernel","dependsOn":["identity"]},
    {"key":"demo","name":"Demo","tier":"optional","dependsOn":["identity"]},
    {"key":"extra","name":"Extra","tier":"optional","dependsOn":["demo"]}]',
  '[{"key":"platform.settings.manage","module":"platform","label":"x","position":1},
    {"key":"identity.team.manage","module":"identity","label":"x","position":2},
    {"key":"identity.roles.manage","module":"identity","label":"x","position":3},
    {"key":"identity.audit.view","module":"identity","label":"x","position":4},
    {"key":"demo.items.view","module":"demo","label":"x","position":5}]');

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'owner-a@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'owner-b@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'recruiter-a@test.local'),
  ('44444444-4444-4444-4444-444444444444', 'new-a@test.local'),
  ('55555555-5555-5555-5555-555555555555', 'other-a@test.local');

select platform.create_organization('t-acme', 'Acme') as org_a \gset
select platform.create_organization('t-globex', 'Globex') as org_b \gset

insert into identity.roles (organization_id, key, name, permissions)
values (:'org_a', 'recruiter', 'Recruiter', array['identity.team.manage', 'demo.items.view']);

insert into identity.memberships (organization_id, user_id, role_id, status, email) values
  (:'org_a', '11111111-1111-1111-1111-111111111111', (select id from identity.roles where organization_id = :'org_a' and key = 'owner'), 'active', 'owner-a@test.local'),
  (:'org_b', '22222222-2222-2222-2222-222222222222', (select id from identity.roles where organization_id = :'org_b' and key = 'owner'), 'active', 'owner-b@test.local'),
  (:'org_a', '33333333-3333-3333-3333-333333333333', (select id from identity.roles where organization_id = :'org_a' and key = 'recruiter'), 'active', 'recruiter-a@test.local'),
  (:'org_a', '55555555-5555-5555-5555-555555555555', (select id from identity.roles where organization_id = :'org_a' and key = 'employee'), 'active', 'other-a@test.local');

select throws_ok(
  format($$insert into identity.memberships (organization_id, user_id, role_id, status, email)
           values (%L, '44444444-4444-4444-4444-444444444444', (select id from identity.roles where organization_id = %L and key = 'owner'), 'active', 'x@y.z')$$, :'org_a', :'org_a'),
  '23505', null, 'an organization has exactly one Owner');

select throws_ok(format($$select platform.set_org_module(%L, 'extra', true)$$, :'org_a'), '23503', null,
  'a module can''t be switched on before its dependencies');
select lives_ok(format($$select platform.set_org_module(%L, 'demo', true)$$, :'org_a'), 'switch demo on for Acme');

-- ---------------------------------------------------------------- Owner of Acme
set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select results_eq($$select slug from platform.organizations$$, array['t-acme'], 'an owner sees only their own organization');
select is((select count(*)::int from identity.memberships), 3, 'and only its members');
select is((select count(*)::int from identity.roles), 4, 'and only its roles');
select is(identity.auth_context('t-globex'), null, 'no auth context for an org you don''t belong to');
select is(
  (identity.auth_context('t-acme')->'permissions'),
  '["platform.settings.manage", "identity.team.manage", "identity.roles.manage", "identity.audit.view", "demo.items.view"]'::jsonb,
  'the Owner''s wildcard expands to every permission of enabled modules');
select is(identity.auth_context(:'org_a')->'org'->>'slug', 't-acme', 'auth context also resolves by org id');
select ok(identity.auth_context('t-acme')->'modules' ? 'demo', 'enabled modules are listed');
select throws_ok(
  format($$update identity.roles set permissions = array['identity.audit.view'] where organization_id = %L and key = 'owner'$$, :'org_a'),
  '42501', null, 'system roles can''t be edited');
select throws_ok(
  $$update identity.memberships set role_id = role_id, status = 'disabled' where user_id = '11111111-1111-1111-1111-111111111111'$$,
  '42501', null, 'nobody changes their own access');

-- ---------------------------------------------------------------- Recruiter of Acme
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

select is(
  identity.auth_context('t-acme')->'permissions',
  '["identity.team.manage", "demo.items.view"]'::jsonb,
  'a custom role gets exactly its permissions');
select lives_ok(
  format($$insert into identity.memberships (organization_id, user_id, role_id, email)
           values (%L, '44444444-4444-4444-4444-444444444444', (select id from identity.roles where organization_id = %L and key = 'employee'), 'new-a@test.local')$$, :'org_a', :'org_a'),
  'a recruiter with team.manage can invite with a lesser role');
select throws_ok(
  format($$update identity.memberships set role_id = (select id from identity.roles where organization_id = %L and key = 'admin')
           where user_id = '55555555-5555-5555-5555-555555555555'$$, :'org_a'),
  '42501', 'Only the Owner adds, changes or removes Admins.', 'only the Owner makes Admins');
select throws_ok(
  format($$insert into identity.roles (organization_id, key, name, permissions) values (%L, 'sneaky', 'Sneaky', array['identity.audit.view'])$$, :'org_a'),
  '42501', null, 'can''t create roles without roles.manage');
select throws_ok(
  format($$insert into identity.memberships (organization_id, user_id, role_id, email)
           values (%L, '44444444-4444-4444-4444-444444444444', (select id from identity.roles where organization_id = %L and key = 'employee'), 'x@y.z')$$, :'org_b', :'org_b'),
  '42501', null, 'nobody can invite into an organization they don''t manage');

-- ---------------------------------------------------------------- Switching a module off
reset role;
select platform.set_org_module(:'org_a', 'demo', false);
set local role authenticated;
set local request.jwt.claims to '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
select is_empty($$select private.orgs_where('demo.items.view')$$, 'switching a module off removes its permissions');
select ok(not (identity.auth_context('t-acme')->'modules' ? 'demo'), 'and its module from the context');
select ok(exists (select private.orgs_where('identity.team.manage')), 'kernel permissions stay');

-- ---------------------------------------------------------------- Owner of Globex
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
select is((select count(*)::int from identity.memberships), 1, 'Globex''s owner sees none of Acme''s members');
select is((select count(*)::int from identity.audit_log), 0, 'or Acme''s audit log');
select throws_ok(
  format($$insert into identity.audit_log (organization_id, actor_id, action, entity) values (%L, '22222222-2222-2222-2222-222222222222', 'test.write', 'x')$$, :'org_a'),
  '42501', null, 'and can''t write into Acme');

-- ---------------------------------------------------------------- Anonymous
reset role;
set local role anon;
select throws_ok($$select * from platform.organizations$$, '42501', null, 'anon reads nothing');

select * from finish();
rollback;
