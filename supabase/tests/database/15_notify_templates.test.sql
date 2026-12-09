-- notify: email templates are readable by members, writable with notify.templates.manage, and stay in their org.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-0000000000a1', 'owner-a@templates.test'),
  ('a2000000-0000-0000-0000-0000000000a2', 'member-a@templates.test'),
  ('b1000000-0000-0000-0000-0000000000b1', 'owner-b@templates.test');
select platform.create_organization('templates-a', 'A') as org_a \gset
select platform.create_organization('templates-b', 'B') as org_b \gset
insert into identity.roles (organization_id, key, name, permissions) values (:'org_a', 'viewer', 'Viewer', array['talent.candidates.view']);
insert into identity.memberships (organization_id, user_id, role_id, status, email) values
  (:'org_a', 'a1000000-0000-0000-0000-0000000000a1', (select id from identity.roles where organization_id = :'org_a' and key = 'owner'), 'active', 'owner-a@templates.test'),
  (:'org_a', 'a2000000-0000-0000-0000-0000000000a2', (select id from identity.roles where organization_id = :'org_a' and key = 'viewer'), 'active', 'member-a@templates.test'),
  (:'org_b', 'b1000000-0000-0000-0000-0000000000b1', (select id from identity.roles where organization_id = :'org_b' and key = 'owner'), 'active', 'owner-b@templates.test');
insert into notify.email_templates (organization_id, name, subject, body) values (:'org_b', 'B only', 'Hi', 'Body');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a1000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select lives_ok(
  format($$insert into notify.email_templates (organization_id, name, subject, body, created_by) values (%L, 'Invite', 'Hello {{first_name}}', 'Welcome', 'a1000000-0000-0000-0000-0000000000a1')$$, :'org_a'),
  'an owner adds a template');
select throws_ok(
  format($$insert into notify.email_templates (organization_id, name, subject, body, created_by) values (%L, 'Invite', 'x', 'y', 'a1000000-0000-0000-0000-0000000000a1')$$, :'org_a'),
  '23505', null, 'names are unique in an organization');
select throws_ok(
  format($$insert into notify.email_templates (organization_id, name, subject, body, created_by, kit_ref) values (%L, 'K', 'x', 'y', 'a1000000-0000-0000-0000-0000000000a1', 'k1')$$, :'org_a'),
  '42501', null, 'staff can''t set kit_ref');
select is((select count(*)::int from notify.email_templates), 1, 'and see only their own organization''s templates');

select set_config('request.jwt.claims', '{"sub": "a2000000-0000-0000-0000-0000000000a2", "role": "authenticated"}', true);
select is((select count(*)::int from notify.email_templates), 1, 'a member without the permission can read them');
select throws_ok(
  format($$insert into notify.email_templates (organization_id, name, subject, body, created_by) values (%L, 'Mine', 'x', 'y', 'a2000000-0000-0000-0000-0000000000a2')$$, :'org_a'),
  '42501', null, 'but not add one');
update notify.email_templates set subject = 'Changed' where name = 'Invite';
select is((select subject from notify.email_templates where name = 'Invite'), 'Hello {{first_name}}', 'or change one');

select set_config('request.jwt.claims', '{"sub": "b1000000-0000-0000-0000-0000000000b1", "role": "authenticated"}', true);
delete from notify.email_templates where name = 'Invite';
reset role;
select is((select count(*)::int from notify.email_templates where name = 'Invite'), 1, 'another organization''s owner can''t delete it');

select * from finish();
rollback;
