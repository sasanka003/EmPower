-- =============================================================================
-- assessments: invitations, attempts, answers, proctoring events and scores.
--
-- Candidates have NO row-level access to these tables: versions hold the
-- rubric and correct options, and attempts hold scores. The candidate portal
-- goes through @emlynk/assessments' system code, which names the signed-in
-- candidate in every call.
--
-- The deadline is enforced here, not in the browser: start_attempt() sets it
-- and queues the finalize job in the same transaction.
-- =============================================================================

select pgmq.create('assessments_finalize');
select pgmq.create('assessments_submitted');
select pgmq.create('assessments_score');

create table assessments.invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  assessment_id uuid not null references assessments.assessments (id) on delete cascade,
  candidate_id uuid not null references talent.candidates (id) on delete cascade,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (assessment_id, candidate_id)
);
create index invites_org_assessment_idx on assessments.invites (organization_id, assessment_id, created_at desc, id desc);
create index invites_candidate_idx on assessments.invites (candidate_id);
create index invites_invited_by_idx on assessments.invites (invited_by);

create table assessments.attempts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  assessment_id uuid not null references assessments.assessments (id) on delete cascade,
  version_id uuid not null references assessments.versions (id),
  candidate_id uuid not null references talent.candidates (id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'auto_submitted')),
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  submitted_at timestamptz,
  review_status text not null default 'pending_review' check (review_status in ('pending_ai', 'pending_review', 'reviewed')),
  -- Tasks still waiting for an AI score.
  ai_pending uuid[] not null default '{}',
  ai_failed boolean not null default false,
  total_score numeric(8, 2),
  max_score numeric(8, 2) not null check (max_score >= 0),
  user_agent text check (char_length(user_agent) <= 500),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assessment_id, candidate_id),
  check (deadline_at > started_at),
  check ((status = 'in_progress') = (submitted_at is null))
);
create index attempts_org_started_idx on assessments.attempts (organization_id, started_at desc, id desc);
create index attempts_org_assessment_idx on assessments.attempts (organization_id, assessment_id, started_at desc, id desc);
create index attempts_version_idx on assessments.attempts (version_id);
create index attempts_candidate_idx on assessments.attempts (candidate_id);
create index attempts_reviewed_by_idx on assessments.attempts (reviewed_by);
create trigger attempts_updated_at before update on assessments.attempts
  for each row execute function private.set_updated_at();

-- task_id below is an id inside the frozen version snapshot, so it has no FK.
create table assessments.responses (
  attempt_id uuid not null references assessments.attempts (id) on delete cascade,
  task_id uuid not null,
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 50000),
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (attempt_id, task_id)
);
create index responses_org_idx on assessments.responses (organization_id);

create table assessments.response_files (
  file_id uuid primary key references files.objects (id) on delete cascade,
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  attempt_id uuid not null references assessments.attempts (id) on delete cascade,
  task_id uuid not null,
  -- False while the browser is still uploading.
  confirmed boolean not null default false,
  created_at timestamptz not null default now()
);
create index response_files_attempt_idx on assessments.response_files (attempt_id, task_id);
create index response_files_org_idx on assessments.response_files (organization_id);

create table assessments.attempt_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  attempt_id uuid not null references assessments.attempts (id) on delete cascade,
  type text not null check (type in ('tab_hidden', 'tab_visible', 'blur', 'focus', 'paste', 'resume')),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  occurred_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index attempt_events_attempt_idx on assessments.attempt_events (attempt_id, occurred_at);
create index attempt_events_org_idx on assessments.attempt_events (organization_id);

-- One row per scoring of a task: automatic (multiple choice), AI, or a reviewer's.
create table assessments.evaluations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  attempt_id uuid not null references assessments.attempts (id) on delete cascade,
  task_id uuid not null,
  source text not null check (source in ('auto', 'ai', 'manual')),
  total_marks numeric(8, 2) not null check (total_marks >= 0),
  points jsonb not null default '[]'::jsonb check (jsonb_typeof(points) = 'array'),
  feedback text not null default '' check (char_length(feedback) <= 4000),
  model text,
  prompt_version text,
  confidence numeric(3, 2) check (confidence between 0 and 1),
  injection_suspected boolean not null default false,
  token_usage jsonb,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index evaluations_attempt_idx on assessments.evaluations (attempt_id, task_id, created_at desc);
create index evaluations_org_idx on assessments.evaluations (organization_id);
create index evaluations_created_by_idx on assessments.evaluations (created_by);
create unique index evaluations_one_auto_idx on assessments.evaluations (attempt_id, task_id) where source = 'auto';

-- Row-level security ----------------------------------------------------------
alter table assessments.invites enable row level security;
alter table assessments.attempts enable row level security;
alter table assessments.responses enable row level security;
alter table assessments.response_files enable row level security;
alter table assessments.attempt_events enable row level security;
alter table assessments.evaluations enable row level security;

create policy invites_read on assessments.invites for select to authenticated
  using (organization_id in (select private.orgs_where('assessments.assessments.view')));
create policy invites_insert on assessments.invites for insert to authenticated
  with check (organization_id in (select private.orgs_where('assessments.invites.manage')) and invited_by = (select auth.uid()));
create policy invites_delete on assessments.invites for delete to authenticated
  using (organization_id in (select private.orgs_where('assessments.invites.manage')));
revoke update on assessments.invites from authenticated;

create policy attempts_read on assessments.attempts for select to authenticated
  using (organization_id in (select private.orgs_where('assessments.submissions.view')));
create policy responses_read on assessments.responses for select to authenticated
  using (organization_id in (select private.orgs_where('assessments.submissions.view')));
create policy response_files_read on assessments.response_files for select to authenticated
  using (organization_id in (select private.orgs_where('assessments.submissions.view')));
create policy attempt_events_read on assessments.attempt_events for select to authenticated
  using (organization_id in (select private.orgs_where('assessments.submissions.view')));
create policy evaluations_read on assessments.evaluations for select to authenticated
  using (organization_id in (select private.orgs_where('assessments.submissions.view')));

-- Reviewers may mark an attempt reviewed and add their own scores. Nothing else.
revoke insert, update, delete on assessments.attempts, assessments.responses, assessments.response_files,
  assessments.attempt_events, assessments.evaluations from authenticated;
grant update (review_status, reviewed_by, reviewed_at) on assessments.attempts to authenticated;
grant insert on assessments.evaluations to authenticated;

create policy attempts_review on assessments.attempts for update to authenticated
  using (organization_id in (select private.orgs_where('assessments.submissions.review')) and status <> 'in_progress')
  with check (organization_id in (select private.orgs_where('assessments.submissions.review'))
    and review_status = 'reviewed' and reviewed_by = (select auth.uid()));
create policy evaluations_insert on assessments.evaluations for insert to authenticated
  with check (
    organization_id in (select private.orgs_where('assessments.submissions.review'))
    and source = 'manual'
    and created_by = (select auth.uid())
    and exists (select 1 from assessments.attempts a
                where a.id = attempt_id and a.organization_id = evaluations.organization_id and a.status <> 'in_progress'));

-- Integrity -------------------------------------------------------------------
-- An invitation names an assessment and a candidate of its own organization.
create function private.guard_assessment_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from assessments.assessments a where a.id = new.assessment_id and a.organization_id = new.organization_id)
     or not exists (select 1 from talent.candidates c where c.id = new.candidate_id and c.organization_id = new.organization_id) then
    raise exception 'That belongs to another organization.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_assessment_invite() from public;
create trigger invites_guard before insert or update on assessments.invites
  for each row execute function private.guard_assessment_invite();

-- A task's score is the latest reviewer's, else the latest automatic or AI one;
-- the attempt's total is the sum over scored tasks.
create function private.recompute_attempt_score() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update assessments.attempts a
  set total_score = (
    select sum(t.total_marks) from (
      select distinct on (e.task_id) e.total_marks
      from assessments.evaluations e
      where e.attempt_id = new.attempt_id
      order by e.task_id, (e.source = 'manual') desc, e.created_at desc
    ) t)
  where a.id = new.attempt_id;
  return null;
end;
$$;
revoke all on function private.recompute_attempt_score() from public;
create trigger evaluations_score after insert on assessments.evaluations
  for each row execute function private.recompute_attempt_score();

-- Taking ----------------------------------------------------------------------
-- Service role only: the portal has authenticated the candidate.

/** Seconds after the deadline in which a write already on its way is still taken. */
create function assessments.grace_seconds() returns integer
language sql immutable set search_path = '' as $$ select 30 $$;

/**
 * Starts the candidate's one attempt (or returns the one they have) and queues
 * its finalization for when the time is up.
 */
create function assessments.start_attempt(p_org uuid, p_assessment_id uuid, p_candidate_id uuid, p_user_agent text default null)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
  v_assessment record;
  v_snapshot jsonb;
  v_now timestamptz := clock_timestamp();
  v_deadline timestamptz;
begin
  select a.id into v_id from assessments.attempts a
  where a.organization_id = p_org and a.assessment_id = p_assessment_id and a.candidate_id = p_candidate_id;
  if found then
    return v_id;
  end if;

  if not private.org_module_enabled(p_org, 'assessments') then
    raise exception 'Assessment not found.' using errcode = 'P0002';
  end if;
  select a.status, a.opens_at, a.closes_at, a.current_version_id into v_assessment
  from assessments.assessments a where a.id = p_assessment_id and a.organization_id = p_org for share;
  if not found or not exists (
    select 1 from assessments.invites i
    where i.organization_id = p_org and i.assessment_id = p_assessment_id and i.candidate_id = p_candidate_id) then
    raise exception 'Assessment not found.' using errcode = 'P0002';
  end if;
  if v_assessment.status <> 'live' or v_assessment.current_version_id is null
     or coalesce(v_assessment.opens_at > v_now, false) or coalesce(v_assessment.closes_at <= v_now, false) then
    raise exception 'This assessment isn''t open.' using errcode = '22023';
  end if;

  select v.snapshot into v_snapshot from assessments.versions v where v.id = v_assessment.current_version_id;
  v_deadline := v_now + make_interval(mins => (v_snapshot ->> 'durationMinutes')::integer);
  if v_assessment.closes_at is not null then
    v_deadline := least(v_deadline, v_assessment.closes_at);
  end if;

  insert into assessments.attempts (organization_id, assessment_id, version_id, candidate_id, started_at, deadline_at, max_score, user_agent)
  values (p_org, p_assessment_id, v_assessment.current_version_id, p_candidate_id, v_now, v_deadline,
          (v_snapshot ->> 'totalMarks')::numeric, left(p_user_agent, 500))
  on conflict (assessment_id, candidate_id) do nothing
  returning id into v_id;

  if v_id is null then -- started concurrently
    select a.id into v_id from assessments.attempts a
    where a.assessment_id = p_assessment_id and a.candidate_id = p_candidate_id;
    return v_id;
  end if;

  perform jobs.enqueue('assessments_finalize', jsonb_build_object('attemptId', v_id),
    ceil(extract(epoch from (v_deadline - v_now)))::integer + assessments.grace_seconds());
  return v_id;
end;
$$;

/** Locks the candidate's attempt and checks it still takes writes. 55000: time is up or already submitted. */
create function assessments.writable_attempt(p_attempt_id uuid, p_candidate_id uuid) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v record;
begin
  select a.organization_id, a.status, a.deadline_at into v
  from assessments.attempts a where a.id = p_attempt_id and a.candidate_id = p_candidate_id for share;
  if not found then
    raise exception 'Attempt not found.' using errcode = 'P0002';
  end if;
  if v.status <> 'in_progress' or clock_timestamp() > v.deadline_at + make_interval(secs => assessments.grace_seconds()) then
    raise exception 'Time is up.' using errcode = '55000';
  end if;
  return v.organization_id;
end;
$$;

/** Autosave. A null part is left as it is. */
create function assessments.save_response(p_attempt_id uuid, p_candidate_id uuid, p_task_id uuid, p_body text, p_answers jsonb)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_org uuid := assessments.writable_attempt(p_attempt_id, p_candidate_id);
begin
  insert into assessments.responses as r (attempt_id, task_id, organization_id, body, answers)
  values (p_attempt_id, p_task_id, v_org, coalesce(p_body, ''), coalesce(p_answers, '{}'::jsonb))
  on conflict (attempt_id, task_id) do update
  set body = coalesce(p_body, r.body), answers = coalesce(p_answers, r.answers), updated_at = now();
end;
$$;

/** Submits once; later calls do nothing. True when this call submitted it. */
create function assessments.submit_attempt(p_attempt_id uuid, p_auto boolean) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  update assessments.attempts
  set status = case when p_auto or clock_timestamp() > deadline_at then 'auto_submitted' else 'submitted' end,
      submitted_at = least(clock_timestamp(), deadline_at)
  where id = p_attempt_id and status = 'in_progress';
  if not found then
    return false;
  end if;
  perform jobs.enqueue('assessments_submitted', jsonb_build_object('attemptId', p_attempt_id));
  return true;
end;
$$;

-- Scoring ----------------------------------------------------------------------
/** Queues AI scoring of these tasks. */
create function assessments.request_ai_scores(p_attempt_id uuid, p_task_ids uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_task uuid;
  v_now timestamptz := clock_timestamp();
begin
  update assessments.attempts
  set ai_pending = p_task_ids, ai_failed = false,
      review_status = case when cardinality(p_task_ids) > 0 then 'pending_ai' else review_status end,
      reviewed_by = case when cardinality(p_task_ids) > 0 then null else reviewed_by end,
      reviewed_at = case when cardinality(p_task_ids) > 0 then null else reviewed_at end
  where id = p_attempt_id and status <> 'in_progress';
  if not found then
    return;
  end if;
  foreach v_task in array p_task_ids loop
    perform jobs.enqueue('assessments_score',
      jsonb_build_object('attemptId', p_attempt_id, 'taskId', v_task, 'requestedAt', v_now));
  end loop;
end;
$$;

/** One task's AI scoring finished or gave up; the last one hands the attempt to reviewers. */
create function assessments.finish_ai_task(p_attempt_id uuid, p_task_id uuid, p_failed boolean) returns void
language sql security invoker set search_path = '' as $$
  update assessments.attempts
  set ai_pending = array_remove(ai_pending, p_task_id),
      ai_failed = ai_failed or p_failed,
      review_status = case
        when review_status = 'pending_ai' and cardinality(array_remove(ai_pending, p_task_id)) = 0 then 'pending_review'
        else review_status end
  where id = p_attempt_id;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'assessments.grace_seconds()',
    'assessments.start_attempt(uuid, uuid, uuid, text)',
    'assessments.writable_attempt(uuid, uuid)',
    'assessments.save_response(uuid, uuid, uuid, text, jsonb)',
    'assessments.submit_attempt(uuid, boolean)',
    'assessments.request_ai_scores(uuid, uuid[])',
    'assessments.finish_ai_task(uuid, uuid, boolean)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;
