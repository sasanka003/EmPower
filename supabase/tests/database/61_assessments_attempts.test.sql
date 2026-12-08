-- assessments: invitations, attempts, deadlines, finalization, scoring and who may see what.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'owner-a@attempts.test'),
  ('b0000000-0000-0000-0000-00000000000b', 'owner-b@attempts.test'),
  ('c0000000-0000-0000-0000-00000000000c', 'reader-a@attempts.test'),
  ('d0000000-0000-0000-0000-00000000000d', 'candidate@attempts.test');

select platform.create_organization('attempts-a', 'A') as org_a \gset
select platform.create_organization('attempts-b', 'B') as org_b \gset
insert into platform.org_modules (organization_id, module_key, enabled) values
  (:'org_a', 'talent', true), (:'org_a', 'assessments', true), (:'org_b', 'talent', true), (:'org_b', 'assessments', true);

insert into identity.roles (organization_id, key, name, permissions)
values (:'org_a', 'reader', 'Reader', array['assessments.submissions.view', 'assessments.assessments.view']);
insert into identity.memberships (organization_id, user_id, role_id, status, email) values
  (:'org_a', 'a0000000-0000-0000-0000-00000000000a', (select id from identity.roles where organization_id = :'org_a' and key = 'owner'), 'active', 'owner-a@attempts.test'),
  (:'org_b', 'b0000000-0000-0000-0000-00000000000b', (select id from identity.roles where organization_id = :'org_b' and key = 'owner'), 'active', 'owner-b@attempts.test'),
  (:'org_a', 'c0000000-0000-0000-0000-00000000000c', (select id from identity.roles where organization_id = :'org_a' and key = 'reader'), 'active', 'reader-a@attempts.test');

insert into talent.candidates (id, organization_id, first_name, email, auth_user_id) values
  ('cccccccc-0000-4000-8000-000000000001', :'org_a', 'Cand', 'candidate@attempts.test', 'd0000000-0000-0000-0000-00000000000d'),
  ('cccccccc-0000-4000-8000-000000000002', :'org_b', 'Other', 'other@attempts.test', null);

-- A live assessment with a 30-minute version, and one that closes in 5 minutes.
insert into assessments.assessments (id, organization_id, title, slug) values
  ('aaaaaaaa-0000-4000-8000-000000000001', :'org_a', 'Live', 'live'),
  ('aaaaaaaa-0000-4000-8000-000000000002', :'org_a', 'Closing', 'closing'),
  ('aaaaaaaa-0000-4000-8000-000000000003', :'org_a', 'Draft', 'draft');
insert into assessments.versions (id, organization_id, assessment_id, number, snapshot) values
  ('aaaaaaaa-0000-4000-8000-0000000000f1', :'org_a', 'aaaaaaaa-0000-4000-8000-000000000001', 1, '{"durationMinutes": 30, "totalMarks": 10}'),
  ('aaaaaaaa-0000-4000-8000-0000000000f2', :'org_a', 'aaaaaaaa-0000-4000-8000-000000000002', 1, '{"durationMinutes": 30, "totalMarks": 10}');
update assessments.assessments set current_version_id = 'aaaaaaaa-0000-4000-8000-0000000000f1', status = 'live' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
update assessments.assessments set current_version_id = 'aaaaaaaa-0000-4000-8000-0000000000f2', status = 'live', closes_at = now() + interval '5 minutes'
where id = 'aaaaaaaa-0000-4000-8000-000000000002';

-- Invitations -----------------------------------------------------------------
select throws_ok(
  format($$insert into assessments.invites (organization_id, assessment_id, candidate_id) values (%L, 'aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002')$$, :'org_a'),
  '23514', null, 'cannot invite a candidate of another organization');
insert into assessments.invites (organization_id, assessment_id, candidate_id) values
  (:'org_a', 'aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001'),
  (:'org_a', 'aaaaaaaa-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000001'),
  (:'org_a', 'aaaaaaaa-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000001');

-- Starting (service role, as the portal does) -----------------------------------
set local role service_role;
select throws_ok(
  format($$select assessments.start_attempt(%L, 'aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002')$$, :'org_a'),
  'P0002', null, 'a candidate who was not invited cannot start');
select throws_ok(
  format($$select assessments.start_attempt(%L, 'aaaaaaaa-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000001')$$, :'org_a'),
  '22023', null, 'an assessment that is not live cannot be started');

select assessments.start_attempt(:'org_a', 'aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'test-agent') as attempt_1 \gset
select is(assessments.start_attempt(:'org_a', 'aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001'), :'attempt_1'::uuid,
  'starting again returns the same attempt');
select ok((select deadline_at - started_at = interval '30 minutes' and max_score = 10 from assessments.attempts where id = :'attempt_1'),
  'the deadline is the duration after the start, and the maximum comes from the version');
reset role;
select ok(
  (select vt between now() + interval '30 minutes 25 seconds' and clock_timestamp() + interval '30 minutes 35 seconds'
   from pgmq.q_assessments_finalize where message ->> 'attemptId' = :'attempt_1'),
  'finalization is queued for the deadline plus 30 seconds of grace');
set local role service_role;

select assessments.start_attempt(:'org_a', 'aaaaaaaa-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000001') as attempt_2 \gset
select ok((select deadline_at <= now() + interval '5 minutes' from assessments.attempts where id = :'attempt_2'),
  'an assessment closing sooner than the duration cuts the deadline');

-- Saving ------------------------------------------------------------------------
select lives_ok(
  format($$select assessments.save_response(%L, 'cccccccc-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000001', 'my answer', null)$$, :'attempt_1'),
  'the candidate saves an answer');
select lives_ok(
  format($$select assessments.save_response(%L, 'cccccccc-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000001', null, '{"q": {"text": "x"}}')$$, :'attempt_1'),
  'saving answers keeps the written text');
select is((select body from assessments.responses where attempt_id = :'attempt_1'), 'my answer', 'a null part is left as it was');
select throws_ok(
  format($$select assessments.save_response(%L, 'cccccccc-0000-4000-8000-000000000002', 'eeeeeeee-0000-4000-8000-000000000001', 'x', null)$$, :'attempt_1'),
  'P0002', null, 'another candidate cannot write to the attempt');

reset role;
update assessments.attempts set started_at = now() - interval '2 hours', deadline_at = now() - interval '1 minute' where id = :'attempt_2';
set local role service_role;
select throws_ok(
  format($$select assessments.save_response(%L, 'cccccccc-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000001', 'late', null)$$, :'attempt_2'),
  '55000', null, 'writes after the deadline and grace are refused');

-- Submitting ---------------------------------------------------------------------
select is(assessments.submit_attempt(:'attempt_2', true), true, 'finalization submits a lapsed attempt');
select is(assessments.submit_attempt(:'attempt_2', true), false, 'and does nothing the second time');
select results_eq(
  format($$select status, submitted_at = deadline_at from assessments.attempts where id = %L$$, :'attempt_2'),
  $$values ('auto_submitted'::text, true)$$, 'it is auto-submitted, at the deadline');
select is(assessments.submit_attempt(:'attempt_1', false), true, 'the candidate submits in time');
select is((select status from assessments.attempts where id = :'attempt_1'), 'submitted', 'as submitted, not auto-submitted');
reset role;
select is((select count(*)::int from pgmq.q_assessments_submitted where message ->> 'attemptId' in (:'attempt_1', :'attempt_2')), 2,
  'each submission queues its follow-up work once');
set local role service_role;

-- AI scoring bookkeeping ---------------------------------------------------------
select assessments.request_ai_scores(:'attempt_1', array['eeeeeeee-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000002']::uuid[]);
select is((select review_status from assessments.attempts where id = :'attempt_1'), 'pending_ai', 'asking for AI scores marks it as scoring');
select assessments.finish_ai_task(:'attempt_1', 'eeeeeeee-0000-4000-8000-000000000001', false);
select assessments.finish_ai_task(:'attempt_1', 'eeeeeeee-0000-4000-8000-000000000002', true);
select results_eq(
  format($$select review_status, ai_failed from assessments.attempts where id = %L$$, :'attempt_1'),
  $$values ('pending_review'::text, true)$$, 'the last task hands it to reviewers, noting the failure');

insert into assessments.evaluations (organization_id, attempt_id, task_id, source, total_marks)
values (:'org_a', :'attempt_1', 'eeeeeeee-0000-4000-8000-000000000001', 'ai', 4);
reset role;

-- Staff access ---------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select throws_ok(
  format($$select assessments.start_attempt(%L, 'aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001')$$, :'org_a'),
  '42501', null, 'staff cannot call the taking functions');
select lives_ok(
  format($$insert into assessments.evaluations (organization_id, attempt_id, task_id, source, total_marks, created_by)
           values (%L, %L, 'eeeeeeee-0000-4000-8000-000000000001', 'manual', 7, 'a0000000-0000-0000-0000-00000000000a')$$, :'org_a', :'attempt_1'),
  'a reviewer adds their own score');
select is((select total_score from assessments.attempts where id = :'attempt_1'), 7.00::numeric, 'the reviewer''s score replaces the AI''s');
select throws_ok(
  format($$insert into assessments.evaluations (organization_id, attempt_id, task_id, source, total_marks, created_by)
           values (%L, %L, 'eeeeeeee-0000-4000-8000-000000000002', 'ai', 10, 'a0000000-0000-0000-0000-00000000000a')$$, :'org_a', :'attempt_1'),
  '42501', null, 'staff cannot pass a score off as the AI''s');
select throws_ok(
  format($$update assessments.attempts set status = 'in_progress', submitted_at = null where id = %L$$, :'attempt_1'),
  '42501', null, 'staff cannot reopen an attempt');

select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
select throws_ok(
  format($$insert into assessments.evaluations (organization_id, attempt_id, task_id, source, total_marks, created_by)
           values (%L, %L, 'eeeeeeee-0000-4000-8000-000000000001', 'manual', 1, 'c0000000-0000-0000-0000-00000000000c')$$, :'org_a', :'attempt_1'),
  '42501', null, 'someone who may only see submissions cannot score them');

select set_config('request.jwt.claims', '{"sub":"b0000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is_empty($$select 1 from assessments.attempts union all select 1 from assessments.responses union all select 1 from assessments.invites$$,
  'another organization sees no invitations, attempts or answers');

select set_config('request.jwt.claims', '{"sub":"d0000000-0000-0000-0000-00000000000d","role":"authenticated"}', true);
select is_empty($$select 1 from assessments.attempts union all select 1 from assessments.versions union all select 1 from assessments.evaluations$$,
  'the candidate reads nothing directly: not their attempt, the answer key or scores');

select * from finish();
rollback;
