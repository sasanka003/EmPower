-- Queue wrappers and event publishing.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

-- Service role path (tests run as postgres, like the service role: no auth.uid()).
select ok(jobs.enqueue('notify_email', '{"to":"a@b.c"}') > 0, 'enqueue returns a message id');

select is((select count(*)::int from jobs.claim('notify_email', 10, 30)), 1, 'claim returns the message');
select is((select count(*)::int from jobs.claim('notify_email', 10, 30)), 0, 'a claimed message is hidden from other workers');

select jobs.enqueue('notify_email', '{"to":"x@y.z"}') as msg \gset
select jobs.retry_later('notify_email', :msg, 1);
select is((select count(*)::int from jobs.claim('notify_email', 10, 30)), 0, 'retry_later hides the message for the backoff');

select jobs.bury('notify_email', :msg, 6, '{"to":"x@y.z"}', 'smtp down');
select is((select error from jobs.dead_letters where msg_id = :msg), 'smtp down', 'bury keeps the message and the reason');

-- Events
select platform.create_organization('t-jobs', 'Jobs Org') as org \gset
select platform.create_organization('t-other', 'Other Org') as other \gset
insert into auth.users (id, email) values ('66666666-6666-6666-6666-666666666666', 'member@test.local');
insert into identity.memberships (organization_id, user_id, role_id, status, email)
select :'org', '66666666-6666-6666-6666-666666666666', id, 'active', 'member@test.local'
from identity.roles where organization_id = :'org' and key = 'employee';

set local role authenticated;
set local request.jwt.claims to '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}';

select lives_ok(format($$select jobs.publish_event('demo.thing_happened', %L, '{"n":1}')$$, :'org'), 'members publish events for their org');
select throws_ok(format($$select jobs.publish_event('demo.thing_happened', %L, '{}')$$, :'other'), '42501', null, 'but not for another org');
select throws_ok($$select jobs.enqueue('notify_email', '{}')$$, '42501', null, 'users can''t enqueue directly');

reset role;
select is(
  (select message->>'actorId' from pgmq.q_platform_events order by msg_id desc limit 1),
  '66666666-6666-6666-6666-666666666666',
  'events record who caused them');

select * from finish();
rollback;
