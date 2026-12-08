-- files: the table and the bucket are service-role only.
begin;
select plan(4);

select ok(
  (select relrowsecurity from pg_class where oid = 'files.objects'::regclass),
  'RLS is on for files.objects'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'files'),
  0,
  'files.objects has no policies: only the service role reads it'
);
select is(
  (select public from storage.buckets where id = 'org-files'),
  false,
  'the org-files bucket is private'
);

-- A signed-in member of an organization sees nothing.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0000000a-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_ok('select id from files.objects', '42501', null, 'members cannot read stored files at all');
reset role;

select * from finish();
rollback;
