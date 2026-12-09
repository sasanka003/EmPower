-- Local development data. Runs on `pnpm db:reset`, never in production.
--
--   ops@empower.local      console operator           password: empower-dev-pass
--   owner@emlynk.local     Owner of EMLYNK            password: empower-dev-pass
--   owner@acme.local       Owner of Acme (2nd tenant) password: empower-dev-pass
--
-- Two tenants on purpose: anything from one appearing in the other is a bug.

create function pg_temp.dev_user(p_id uuid, p_email text, p_name text) returns uuid
language sql as $$
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt('empower-dev-pass', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name, 'password_set', true),
    now(), now(), '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), p_id, p_id::text, jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true), 'email', now(), now(), now());
  select p_id;
$$;

select pg_temp.dev_user('0000000a-0000-4000-8000-000000000001', 'ops@empower.local', 'Platform Operator');
select pg_temp.dev_user('0000000a-0000-4000-8000-000000000002', 'owner@emlynk.local', 'Emlynk Owner');
select pg_temp.dev_user('0000000a-0000-4000-8000-000000000003', 'owner@acme.local', 'Acme Owner');

insert into platform.operators (user_id) values ('0000000a-0000-4000-8000-000000000001');

do $$
declare
  v_emlynk uuid := platform.create_organization('emlynk', 'EMLYNK', 'LK', 'Asia/Colombo');
  v_acme uuid := platform.create_organization('acme', 'Acme Corporation', 'GB', 'Europe/London');
begin
  insert into identity.memberships (organization_id, user_id, role_id, status, email, full_name)
  select v_emlynk, '0000000a-0000-4000-8000-000000000002', id, 'active', 'owner@emlynk.local', 'Emlynk Owner'
  from identity.roles where organization_id = v_emlynk and key = 'owner';

  insert into identity.memberships (organization_id, user_id, role_id, status, email, full_name)
  select v_acme, '0000000a-0000-4000-8000-000000000003', id, 'active', 'owner@acme.local', 'Acme Owner'
  from identity.roles where organization_id = v_acme and key = 'owner';

  -- EMLYNK uses the hiring modules; Acme keeps them off, so "module disabled" is visible locally.
  insert into platform.org_modules (organization_id, module_key, enabled) values (v_emlynk, 'talent', true), (v_emlynk, 'assessments', true), (v_emlynk, 'hiring', true), (v_emlynk, 'interviews', true), (v_emlynk, 'mailbox', true);
  -- The hiring inbox, read from Mailpit locally: email careers@emlynk.local to fill it.
  insert into mailbox.accounts (organization_id, provider, address) values (v_emlynk, 'mailpit', 'careers@emlynk.local');
end;
$$;
