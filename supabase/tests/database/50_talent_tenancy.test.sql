-- talent: tenant isolation, module gating, and the candidate's own view.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'owner-a@talent.test'),
  ('b0000000-0000-0000-0000-00000000000b', 'owner-b@talent.test'),
  ('c0000000-0000-0000-0000-00000000000c', 'cand@talent.test');

select platform.create_organization('talent-a', 'A') as org_a \gset
select platform.create_organization('talent-b', 'B') as org_b \gset

insert into identity.memberships (organization_id, user_id, role_id, status, email) values
  (:'org_a', 'a0000000-0000-0000-0000-00000000000a', (select id from identity.roles where organization_id = :'org_a' and key = 'owner'), 'active', 'owner-a@talent.test'),
  (:'org_b', 'b0000000-0000-0000-0000-00000000000b', (select id from identity.roles where organization_id = :'org_b' and key = 'owner'), 'active', 'owner-b@talent.test');

insert into platform.org_modules (organization_id, module_key, enabled) values (:'org_a', 'talent', true), (:'org_b', 'talent', true);
-- The same person is a candidate of both organizations; only B's row is linked to their account.
insert into talent.candidates (organization_id, first_name, email, auth_user_id) values
  (:'org_a', 'In A', 'cand@talent.test', null),
  (:'org_b', 'In B', 'cand@talent.test', 'c0000000-0000-0000-0000-00000000000c');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select results_eq($$select first_name from talent.candidates$$, array['In A'], 'a member sees only their own organization''s candidates');
select throws_ok(
  format($$insert into talent.candidates (organization_id, first_name, email, created_by) values (%L, 'x', 'x@x.test', 'a0000000-0000-0000-0000-00000000000a')$$, :'org_b'),
  '42501', null, 'cannot add candidates to another organization');
select lives_ok(
  format($$insert into talent.candidates (organization_id, first_name, email, created_by) values (%L, 'Mine', 'mine@x.test', 'a0000000-0000-0000-0000-00000000000a')$$, :'org_a'),
  'can add candidates to their own organization');
select throws_ok(
  $$update talent.candidates set auth_user_id = 'a0000000-0000-0000-0000-00000000000a' where first_name = 'In A'$$,
  '42501', null, 'staff cannot link a candidate to an account');

-- The candidate, signed in: their own linked row only, read-only.
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
select results_eq($$select first_name from talent.candidates$$, array['In B'], 'a candidate sees only their own linked row');
select is_empty(
  $$update talent.candidates set first_name = 'Hacked' returning id$$,
  'a candidate cannot change candidate rows');

reset role;
update platform.org_modules set enabled = false where module_key = 'talent';
set local role authenticated;

select is_empty($$select 1 from talent.candidates$$, 'with talent off, the candidate sees nothing');
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select is_empty($$select 1 from talent.candidates$$, 'switching the module off hides its rows from staff');
select throws_ok(
  format($$insert into talent.candidates (organization_id, first_name, email, created_by) values (%L, 'x', 'y@x.test', 'a0000000-0000-0000-0000-00000000000a')$$, :'org_a'),
  '42501', null, 'and blocks writes');

select * from finish();
rollback;
