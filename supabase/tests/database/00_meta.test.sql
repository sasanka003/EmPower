-- Rules every module schema must follow. New schemas are covered automatically:
-- anything that isn't a Postgres/Supabase system schema counts as a module.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create temporary view module_schemas as
  select n.oid, n.nspname
  from pg_namespace n
  where n.nspname !~ '^pg_'
    and n.nspname not in (
      'information_schema', 'public', 'auth', 'storage', 'extensions', 'graphql', 'graphql_public',
      'realtime', '_realtime', 'supabase_functions', 'supabase_migrations', 'vault', 'pgmq', 'cron',
      'net', 'pgsodium', 'pgsodium_masks', 'pgbouncer', '_analytics', 'pgtle', 'pgmq_public');

select ok((select count(*) from module_schemas) >= 5, 'module schemas are discovered');

select is_empty($$
  select s.nspname || '.' || c.relname
  from pg_class c join module_schemas s on s.oid = c.relnamespace
  where c.relkind in ('r', 'p') and not c.relrowsecurity
$$, 'every module table has row-level security enabled');

select is_empty($$
  select con.conrelid::regclass::text || ' ' || con.conname
  from pg_constraint con join module_schemas s on s.oid = con.connamespace
  where con.contype = 'f'
    and not exists (
      select 1 from pg_index i
      where i.indrelid = con.conrelid
        and (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(con.conkey)] @> con.conkey
        and (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(con.conkey)] <@ con.conkey)
$$, 'every foreign key has an index on its leading columns');

-- Tenant data must say whose it is. The few global tables are listed here on purpose.
select is_empty($$
  select s.nspname || '.' || c.relname
  from pg_class c join module_schemas s on s.oid = c.relnamespace
  where c.relkind = 'r'
    and s.nspname <> 'private'
    and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped)
    and s.nspname || '.' || c.relname not in (
      'platform.organizations', 'platform.modules', 'platform.permission_catalogue',
      'platform.operators', 'platform.starter_kits', 'jobs.dead_letters')
$$, 'every tenant table has organization_id');

select is_empty($$
  select p.oid::regprocedure::text
  from pg_proc p join module_schemas s on s.oid = p.pronamespace
  where has_function_privilege('anon', p.oid, 'execute')
$$, 'anon can execute no module function');

select is_empty($$
  select p.oid::regprocedure::text
  from pg_proc p join module_schemas s on s.oid = p.pronamespace
  where p.prosecdef and (p.proconfig is null or not ('search_path=""' = any (p.proconfig)))
$$, 'every security-definer function pins an empty search_path');

select * from finish();
rollback;
