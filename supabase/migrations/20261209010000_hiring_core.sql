-- =============================================================================
-- hiring: workflow templates, jobs (with their own copy of the steps),
-- applications moving through those steps, a timeline, and evaluations.
--
-- Moving applications is one function (hiring.move_applications) so the move,
-- the timeline and the hiring.application_moved event happen together; what a
-- step does on entry (its email, an assessment invite, an interview) runs in
-- the worker, from that event.
-- =============================================================================

create schema if not exists hiring;
revoke all on schema hiring from public;
grant usage on schema hiring to authenticated, service_role;
alter default privileges for role postgres in schema hiring grant all on tables to service_role;
alter default privileges for role postgres in schema hiring grant usage, select on sequences to authenticated, service_role;
alter default privileges for role postgres in schema hiring revoke execute on functions from public;
alter default privileges for role postgres in schema hiring grant execute on functions to service_role;
comment on schema hiring is 'Hiring: workflow templates, jobs, applications and evaluations.';
-- Large moves, in chunks (manifest: jobs).
select pgmq.create('hiring_bulk_move');

-- A step's marking criteria: [{"id": uuid, "description": text, "marks": number}].
create function private.valid_criteria(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 30 and not exists (
    select 1 from jsonb_array_elements(p) c
    where jsonb_typeof(c -> 'id') <> 'string'
       or char_length(coalesce(c ->> 'description', '')) not between 1 and 2000
       or jsonb_typeof(c -> 'marks') <> 'number' or (c ->> 'marks')::numeric <= 0 or (c ->> 'marks')::numeric > 1000);
$$;
-- Check constraints run as the writing role.
grant execute on function private.valid_criteria(jsonb) to authenticated, service_role;

-- Workflow templates ------------------------------------------------------------
create table hiring.workflow_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 2000),
  archived boolean not null default false,
  kit_ref text check (char_length(kit_ref) <= 100),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);
create unique index workflow_templates_kit_ref_idx on hiring.workflow_templates (organization_id, kit_ref) where kit_ref is not null;
create index workflow_templates_created_by_idx on hiring.workflow_templates (created_by);
create trigger workflow_templates_updated_at before update on hiring.workflow_templates for each row execute function private.set_updated_at();

create table hiring.template_steps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  template_id uuid not null references hiring.workflow_templates (id) on delete cascade,
  position integer not null check (position between 1 and 50),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  kind text not null default 'screening' check (kind in ('screening', 'assessment', 'interview', 'offer')),
  email_template_id uuid references notify.email_templates (id) on delete set null,
  assessment_id uuid references assessments.assessments (id) on delete set null,
  guide_md text not null default '' check (char_length(guide_md) <= 20000),
  criteria jsonb not null default '[]'::jsonb check (private.valid_criteria(criteria)),
  unique (template_id, position) deferrable initially deferred
);
create index template_steps_org_idx on hiring.template_steps (organization_id);
create index template_steps_email_template_idx on hiring.template_steps (email_template_id);
create index template_steps_assessment_idx on hiring.template_steps (assessment_id);

-- Jobs ------------------------------------------------------------------------------
create table hiring.jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 10000),
  status text not null default 'open' check (status in ('draft', 'open', 'closed')),
  template_id uuid references hiring.workflow_templates (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  opened_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index jobs_org_created_idx on hiring.jobs (organization_id, created_at desc, id desc);
create index jobs_template_idx on hiring.jobs (template_id);
create index jobs_created_by_idx on hiring.jobs (created_by);
create trigger jobs_updated_at before update on hiring.jobs for each row execute function private.set_updated_at();

create table hiring.job_steps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  job_id uuid not null references hiring.jobs (id) on delete cascade,
  position integer not null check (position between 1 and 50),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  kind text not null default 'screening' check (kind in ('screening', 'assessment', 'interview', 'offer')),
  email_template_id uuid references notify.email_templates (id) on delete set null,
  assessment_id uuid references assessments.assessments (id) on delete set null,
  guide_md text not null default '' check (char_length(guide_md) <= 20000),
  criteria jsonb not null default '[]'::jsonb check (private.valid_criteria(criteria)),
  unique (job_id, position) deferrable initially deferred
);
create index job_steps_org_idx on hiring.job_steps (organization_id);
create index job_steps_email_template_idx on hiring.job_steps (email_template_id);
create index job_steps_assessment_idx on hiring.job_steps (assessment_id);

-- Applications ------------------------------------------------------------------------
create table hiring.applications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  job_id uuid not null references hiring.jobs (id) on delete cascade,
  candidate_id uuid not null references talent.candidates (id) on delete cascade,
  step_id uuid references hiring.job_steps (id) on delete set null,
  status text not null default 'active' check (status in ('active', 'on_hold', 'rejected', 'withdrawn', 'hired')),
  source text not null default 'manual' check (source in ('manual', 'mailbox', 'assessment', 'import')),
  -- Where it came from, e.g. {"messageId": "..."} for the mailbox.
  source_ref jsonb not null default '{}'::jsonb check (jsonb_typeof(source_ref) = 'object'),
  notes text not null default '' check (char_length(notes) <= 10000),
  added_by uuid references auth.users (id) on delete set null,
  moved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, candidate_id)
);
-- The pipeline: one step's active applications, longest-waiting first.
create index applications_step_idx on hiring.applications (job_id, step_id, status, moved_at, id);
create index applications_org_idx on hiring.applications (organization_id, created_at desc);
create index applications_candidate_idx on hiring.applications (candidate_id);
create index applications_step_fk_idx on hiring.applications (step_id);
create index applications_added_by_idx on hiring.applications (added_by);
create trigger applications_updated_at before update on hiring.applications for each row execute function private.set_updated_at();

create table hiring.application_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  application_id uuid not null references hiring.applications (id) on delete cascade,
  type text not null check (type in ('created', 'moved', 'status', 'email', 'note', 'evaluated', 'assessment', 'interview')),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  actor_id uuid references auth.users (id) on delete set null,
  occurred_at timestamptz not null default now()
);
create index application_events_app_idx on hiring.application_events (application_id, occurred_at desc);
create index application_events_org_idx on hiring.application_events (organization_id);
create index application_events_actor_idx on hiring.application_events (actor_id);

-- Evaluations: one per evaluator, application and step.
create table hiring.evaluations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  application_id uuid not null references hiring.applications (id) on delete cascade,
  step_id uuid not null references hiring.job_steps (id) on delete cascade,
  evaluator_id uuid not null references auth.users (id) on delete cascade,
  -- [{"criterionId": "...", "marks": n, "note": "..."}]
  scores jsonb not null default '[]'::jsonb check (jsonb_typeof(scores) = 'array'),
  total numeric(8, 2) not null default 0 check (total >= 0),
  max_total numeric(8, 2) not null default 0 check (max_total >= 0),
  notes text not null default '' check (char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id, step_id, evaluator_id)
);
create index evaluations_org_idx on hiring.evaluations (organization_id);
create index evaluations_step_idx on hiring.evaluations (step_id);
create index evaluations_evaluator_idx on hiring.evaluations (evaluator_id);
create trigger evaluations_updated_at before update on hiring.evaluations for each row execute function private.set_updated_at();

-- Same-organization guards -------------------------------------------------------------
create function private.guard_hiring_refs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name in ('template_steps') then
    if not exists (select 1 from hiring.workflow_templates t where t.id = new.template_id and t.organization_id = new.organization_id) then
      raise exception 'Template belongs to another organization.' using errcode = '42501';
    end if;
  elsif tg_table_name = 'job_steps' then
    if not exists (select 1 from hiring.jobs j where j.id = new.job_id and j.organization_id = new.organization_id) then
      raise exception 'Job belongs to another organization.' using errcode = '42501';
    end if;
  elsif tg_table_name = 'jobs' then
    if new.template_id is not null and not exists (select 1 from hiring.workflow_templates t where t.id = new.template_id and t.organization_id = new.organization_id) then
      raise exception 'Template belongs to another organization.' using errcode = '42501';
    end if;
  elsif tg_table_name = 'applications' then
    if not exists (select 1 from hiring.jobs j where j.id = new.job_id and j.organization_id = new.organization_id)
       or not exists (select 1 from talent.candidates c where c.id = new.candidate_id and c.organization_id = new.organization_id)
       or (new.step_id is not null and not exists (select 1 from hiring.job_steps s where s.id = new.step_id and s.job_id = new.job_id)) then
      raise exception 'Application refers to another organization''s data.' using errcode = '42501';
    end if;
  elsif tg_table_name in ('application_events', 'evaluations') then
    if not exists (select 1 from hiring.applications a where a.id = new.application_id and a.organization_id = new.organization_id) then
      raise exception 'Application belongs to another organization.' using errcode = '42501';
    end if;
    -- (Nested: plpgsql doesn't short-circuit, and application_events has no step_id.)
    if tg_table_name = 'evaluations' then
      if not exists (select 1 from hiring.applications a join hiring.job_steps s on s.job_id = a.job_id where a.id = new.application_id and s.id = new.step_id) then
        raise exception 'That step isn''t part of this job.' using errcode = '42501';
      end if;
    end if;
  end if;
  -- Email templates and assessments, where a step names them.
  if tg_table_name in ('template_steps', 'job_steps') then
    if new.email_template_id is not null and not exists (select 1 from notify.email_templates e where e.id = new.email_template_id and e.organization_id = new.organization_id) then
      raise exception 'Email template belongs to another organization.' using errcode = '42501';
    end if;
    if new.assessment_id is not null and not exists (select 1 from assessments.assessments x where x.id = new.assessment_id and x.organization_id = new.organization_id) then
      raise exception 'Assessment belongs to another organization.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger template_steps_guard before insert or update on hiring.template_steps for each row execute function private.guard_hiring_refs();
create trigger job_steps_guard before insert or update on hiring.job_steps for each row execute function private.guard_hiring_refs();
create trigger jobs_guard before insert or update of template_id on hiring.jobs for each row execute function private.guard_hiring_refs();
create trigger applications_guard before insert or update of job_id, candidate_id, step_id on hiring.applications for each row execute function private.guard_hiring_refs();
create trigger application_events_guard before insert on hiring.application_events for each row execute function private.guard_hiring_refs();
create trigger evaluations_guard before insert or update of application_id, step_id on hiring.evaluations for each row execute function private.guard_hiring_refs();

-- Row-level security -----------------------------------------------------------------
alter table hiring.workflow_templates enable row level security;
alter table hiring.template_steps enable row level security;
alter table hiring.jobs enable row level security;
alter table hiring.job_steps enable row level security;
alter table hiring.applications enable row level security;
alter table hiring.application_events enable row level security;
alter table hiring.evaluations enable row level security;

create policy workflow_templates_read on hiring.workflow_templates for select to authenticated using (organization_id in (select private.orgs_where('hiring.jobs.view')));
create policy workflow_templates_write on hiring.workflow_templates for all to authenticated
  using (organization_id in (select private.orgs_where('hiring.workflows.manage')))
  with check (organization_id in (select private.orgs_where('hiring.workflows.manage')));
create policy template_steps_read on hiring.template_steps for select to authenticated using (organization_id in (select private.orgs_where('hiring.jobs.view')));
create policy template_steps_write on hiring.template_steps for all to authenticated
  using (organization_id in (select private.orgs_where('hiring.workflows.manage')))
  with check (organization_id in (select private.orgs_where('hiring.workflows.manage')));

create policy jobs_read on hiring.jobs for select to authenticated using (organization_id in (select private.orgs_where('hiring.jobs.view')));
create policy jobs_write on hiring.jobs for all to authenticated
  using (organization_id in (select private.orgs_where('hiring.jobs.manage')))
  with check (organization_id in (select private.orgs_where('hiring.jobs.manage')));
create policy job_steps_read on hiring.job_steps for select to authenticated using (organization_id in (select private.orgs_where('hiring.jobs.view')));
create policy job_steps_write on hiring.job_steps for all to authenticated
  using (organization_id in (select private.orgs_where('hiring.jobs.manage')))
  with check (organization_id in (select private.orgs_where('hiring.jobs.manage')));

create policy applications_read on hiring.applications for select to authenticated using (organization_id in (select private.orgs_where('hiring.jobs.view')));
create policy applications_insert on hiring.applications for insert to authenticated
  with check (organization_id in (select private.orgs_where('hiring.applications.manage')) and added_by = (select auth.uid()));
create policy applications_update on hiring.applications for update to authenticated
  using (organization_id in (select private.orgs_where('hiring.applications.manage')))
  with check (organization_id in (select private.orgs_where('hiring.applications.manage')));

create policy application_events_read on hiring.application_events for select to authenticated using (organization_id in (select private.orgs_where('hiring.jobs.view')));
create policy application_events_insert on hiring.application_events for insert to authenticated
  with check (actor_id = (select auth.uid()) and (
    organization_id in (select private.orgs_where('hiring.applications.manage'))
    or (type = 'evaluated' and organization_id in (select private.orgs_where('hiring.applications.evaluate')))));

create policy evaluations_read on hiring.evaluations for select to authenticated using (organization_id in (select private.orgs_where('hiring.jobs.view')));
create policy evaluations_own on hiring.evaluations for all to authenticated
  using (organization_id in (select private.orgs_where('hiring.applications.evaluate')) and evaluator_id = (select auth.uid()))
  with check (organization_id in (select private.orgs_where('hiring.applications.evaluate')) and evaluator_id = (select auth.uid()));

revoke all on all tables in schema hiring from anon, authenticated;
grant select on all tables in schema hiring to authenticated;
grant insert, update, delete on hiring.workflow_templates, hiring.template_steps, hiring.jobs, hiring.job_steps, hiring.evaluations to authenticated;
grant insert (organization_id, job_id, candidate_id, step_id, source, source_ref, notes, added_by) on hiring.applications to authenticated;
grant update (status, notes) on hiring.applications to authenticated;
grant insert (organization_id, application_id, type, payload, actor_id) on hiring.application_events to authenticated;
grant all on all tables in schema hiring to service_role;

-- Moving ------------------------------------------------------------------------------------

/**
 * Moves applications of one job into a step (active again if they were on
 * hold or rejected), records each move, and publishes hiring.application_moved
 * so the step's entry actions (its email, an assessment invite, an interview
 * link) run in the worker. Applications already in that step, hired or
 * withdrawn are left alone. Returns how many moved.
 *
 * Staff call it with their own session (needs hiring.applications.manage);
 * the bulk-move job calls it as the service role and names the actor.
 */
create function hiring.move_applications(p_job_id uuid, p_application_ids uuid[], p_step_id uuid, p_send_email boolean default true, p_actor uuid default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_step hiring.job_steps;
  v_actor uuid := coalesce((select auth.uid()), p_actor);
  v_count integer := 0;
  r record;
begin
  if cardinality(p_application_ids) > 500 then
    raise exception 'Move at most 500 at a time.' using errcode = '22023';
  end if;
  select * into v_step from hiring.job_steps where id = p_step_id and job_id = p_job_id;
  if not found then
    raise exception 'Step not found.' using errcode = 'P0002';
  end if;
  if (select auth.uid()) is not null and v_step.organization_id not in (select private.orgs_where('hiring.applications.manage')) then
    raise exception 'You can''t move candidates in this job.' using errcode = '42501';
  end if;

  for r in
    update hiring.applications
    set step_id = p_step_id, moved_at = now(), status = case when status in ('on_hold', 'rejected') then 'active' else status end
    where organization_id = v_step.organization_id and job_id = p_job_id and id = any (p_application_ids)
      and status not in ('hired', 'withdrawn') and step_id is distinct from p_step_id
    returning id, candidate_id
  loop
    v_count := v_count + 1;
    insert into hiring.application_events (organization_id, application_id, type, payload, actor_id)
    values (v_step.organization_id, r.id, 'moved', jsonb_build_object('stepId', p_step_id, 'step', v_step.name), v_actor);
    perform jobs.publish_event('hiring.application_moved', v_step.organization_id, jsonb_build_object(
      'moveId', gen_random_uuid(), 'applicationId', r.id, 'jobId', p_job_id, 'candidateId', r.candidate_id,
      'stepId', p_step_id, 'kind', v_step.kind, 'assessmentId', v_step.assessment_id, 'emailTemplateId', v_step.email_template_id,
      'sendEmail', p_send_email, 'actorId', v_actor));
  end loop;
  return v_count;
end;
$$;
revoke execute on function hiring.move_applications(uuid, uuid[], uuid, boolean, uuid) from public, anon;
grant execute on function hiring.move_applications(uuid, uuid[], uuid, boolean, uuid) to authenticated, service_role;

/** Copies a template's steps into a job that has none yet. */
create function hiring.copy_template_steps(p_job_id uuid, p_template_id uuid) returns integer
language sql security invoker set search_path = '' as $$
  with ins as (
    insert into hiring.job_steps (organization_id, job_id, position, name, kind, email_template_id, assessment_id, guide_md, criteria)
    select j.organization_id, j.id, s.position, s.name, s.kind, s.email_template_id, s.assessment_id, s.guide_md, s.criteria
    from hiring.jobs j join hiring.template_steps s on s.template_id = p_template_id and s.organization_id = j.organization_id
    where j.id = p_job_id and not exists (select 1 from hiring.job_steps x where x.job_id = j.id)
    returning 1
  )
  select count(*)::int from ins;
$$;
grant execute on function hiring.copy_template_steps(uuid, uuid) to authenticated, service_role;

-- Saving steps -------------------------------------------------------------------------------
-- p_steps: [{"id"?: uuid, "name", "kind", "emailTemplateId", "assessmentId", "guideMd", "criteria"}], in order.

/** Replaces a workflow template's steps (no applications point at them). RLS: hiring.workflows.manage. */
create function hiring.save_template_steps(p_template_id uuid, p_steps jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from hiring.workflow_templates where id = p_template_id for update;
  if not found then
    raise exception 'Workflow not found.' using errcode = 'P0002';
  end if;
  delete from hiring.template_steps where template_id = p_template_id;
  insert into hiring.template_steps (organization_id, template_id, position, name, kind, email_template_id, assessment_id, guide_md, criteria)
  select v_org, p_template_id, s.ord, s.v ->> 'name', coalesce(s.v ->> 'kind', 'screening'),
         nullif(s.v ->> 'emailTemplateId', '')::uuid, nullif(s.v ->> 'assessmentId', '')::uuid,
         coalesce(s.v ->> 'guideMd', ''), coalesce(s.v -> 'criteria', '[]'::jsonb)
  from jsonb_array_elements(p_steps) with ordinality as s (v, ord);
end;
$$;
grant execute on function hiring.save_template_steps(uuid, jsonb) to authenticated, service_role;

/**
 * Saves a job's steps, keeping the ids of steps that stay (so candidates keep
 * their place and evaluations their step). A step that has candidates in it
 * can't be removed. RLS: hiring.jobs.manage.
 */
create function hiring.save_job_steps(p_job_id uuid, p_steps jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_org uuid;
  v_keep uuid[];
  v_busy text;
begin
  select organization_id into v_org from hiring.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;
  select coalesce(array_agg((v ->> 'id')::uuid), '{}') into v_keep
  from jsonb_array_elements(p_steps) v where coalesce(v ->> 'id', '') <> '';

  select s.name into v_busy from hiring.job_steps s
  where s.job_id = p_job_id and s.id <> all (v_keep)
    and exists (select 1 from hiring.applications a where a.step_id = s.id and a.status in ('active', 'on_hold'))
  limit 1;
  if v_busy is not null then
    raise exception 'Candidates are still in "%". Move them to another step before removing it.', v_busy using errcode = '23503';
  end if;

  delete from hiring.job_steps where job_id = p_job_id and id <> all (v_keep);
  -- Positions are unique (deferred), so they can swap within this transaction.
  update hiring.job_steps j
  set position = s.ord, name = s.v ->> 'name', kind = coalesce(s.v ->> 'kind', 'screening'),
      email_template_id = nullif(s.v ->> 'emailTemplateId', '')::uuid, assessment_id = nullif(s.v ->> 'assessmentId', '')::uuid,
      guide_md = coalesce(s.v ->> 'guideMd', ''), criteria = coalesce(s.v -> 'criteria', '[]'::jsonb)
  from jsonb_array_elements(p_steps) with ordinality as s (v, ord)
  where j.job_id = p_job_id and j.id = nullif(s.v ->> 'id', '')::uuid;
  insert into hiring.job_steps (organization_id, job_id, position, name, kind, email_template_id, assessment_id, guide_md, criteria)
  select v_org, p_job_id, s.ord, s.v ->> 'name', coalesce(s.v ->> 'kind', 'screening'),
         nullif(s.v ->> 'emailTemplateId', '')::uuid, nullif(s.v ->> 'assessmentId', '')::uuid,
         coalesce(s.v ->> 'guideMd', ''), coalesce(s.v -> 'criteria', '[]'::jsonb)
  from jsonb_array_elements(p_steps) with ordinality as s (v, ord)
  where coalesce(s.v ->> 'id', '') = '' or not exists (select 1 from hiring.job_steps x where x.id = (s.v ->> 'id')::uuid and x.job_id = p_job_id);
end;
$$;
grant execute on function hiring.save_job_steps(uuid, jsonb) to authenticated, service_role;

/** How many of a job's applications are in each step, by status (RLS applies). A null step_id is "not placed". */
create function hiring.step_counts(p_job_id uuid)
returns table (step_id uuid, status text, n integer)
language sql stable security invoker set search_path = '' as $$
  select a.step_id, a.status, count(*)::int from hiring.applications a where a.job_id = p_job_id group by a.step_id, a.status;
$$;
grant execute on function hiring.step_counts(uuid) to authenticated, service_role;
