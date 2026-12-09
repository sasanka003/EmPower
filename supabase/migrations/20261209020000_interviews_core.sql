-- =============================================================================
-- interviews: open time slots per job step with a panel, and interviews.
--
-- An application entering an "interview" step gets an interview awaiting a
-- time, and the candidate a personal pick-a-slot link (platform.access_tokens,
-- revocable). Booking is one function that locks the slot, so two candidates
-- can't take the same time. Postponing or cancelling frees the slot.
-- =============================================================================

create schema if not exists interviews;
revoke all on schema interviews from public;
grant usage on schema interviews to authenticated, service_role;
alter default privileges for role postgres in schema interviews grant all on tables to service_role;
alter default privileges for role postgres in schema interviews grant usage, select on sequences to authenticated, service_role;
alter default privileges for role postgres in schema interviews revoke execute on functions from public;
alter default privileges for role postgres in schema interviews grant execute on functions to service_role;
comment on schema interviews is 'Interviews: slots, panels, bookings.';

create table interviews.slots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  job_id uuid not null references hiring.jobs (id) on delete cascade,
  -- The interview step it's for; null means any interview step of the job.
  step_id uuid references hiring.job_steps (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  mode text not null check (mode in ('in_person', 'online')),
  location text not null default '' check (char_length(location) <= 500),
  meeting_url text not null default '' check (meeting_url = '' or (meeting_url ~ '^https://' and char_length(meeting_url) <= 1000)),
  instructions text not null default '' check (char_length(instructions) <= 2000),
  status text not null default 'open' check (status in ('open', 'booked', 'cancelled')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint slots_times check (ends_at > starts_at and ends_at - starts_at <= interval '8 hours'),
  constraint slots_place check ((mode = 'in_person' and location <> '') or (mode = 'online' and meeting_url <> ''))
);
create index slots_job_idx on interviews.slots (job_id, starts_at);
create index slots_org_idx on interviews.slots (organization_id, starts_at);
create index slots_step_idx on interviews.slots (step_id);
create index slots_created_by_idx on interviews.slots (created_by);

create table interviews.slot_panel (
  slot_id uuid not null references interviews.slots (id) on delete cascade,
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (slot_id, user_id)
);
create index slot_panel_org_idx on interviews.slot_panel (organization_id);
create index slot_panel_user_idx on interviews.slot_panel (user_id);

create table interviews.interviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  application_id uuid not null references hiring.applications (id) on delete cascade,
  candidate_id uuid not null references talent.candidates (id) on delete cascade,
  job_id uuid not null references hiring.jobs (id) on delete cascade,
  step_id uuid references hiring.job_steps (id) on delete set null,
  status text not null default 'awaiting_selection' check (status in ('awaiting_selection', 'scheduled', 'completed', 'no_show', 'cancelled')),
  slot_id uuid references interviews.slots (id) on delete set null,
  starts_at timestamptz,
  ends_at timestamptz,
  mode text check (mode in ('in_person', 'online')),
  location text not null default '' check (char_length(location) <= 500),
  meeting_url text not null default '' check (char_length(meeting_url) <= 1000),
  instructions text not null default '' check (char_length(instructions) <= 2000),
  -- The calendar invitation's SEQUENCE: each change sends a higher one, so calendars update in place.
  ics_sequence integer not null default 0 check (ics_sequence >= 0),
  notes text not null default '' check (char_length(notes) <= 4000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint interviews_time check ((status <> 'scheduled') or (starts_at is not null and ends_at is not null and slot_id is not null))
);
-- One open interview per application and step.
create unique index interviews_one_open_idx on interviews.interviews (application_id, step_id) where status in ('awaiting_selection', 'scheduled');
-- No double booking: a slot holds one scheduled interview.
create unique index interviews_slot_once_idx on interviews.interviews (slot_id) where status = 'scheduled';
create index interviews_job_idx on interviews.interviews (job_id, status, starts_at);
create index interviews_org_idx on interviews.interviews (organization_id, starts_at);
create index interviews_application_idx on interviews.interviews (application_id);
create index interviews_candidate_idx on interviews.interviews (candidate_id);
create index interviews_step_idx on interviews.interviews (step_id);
create index interviews_slot_idx on interviews.interviews (slot_id);
create index interviews_created_by_idx on interviews.interviews (created_by);
create trigger interviews_updated_at before update on interviews.interviews for each row execute function private.set_updated_at();

create table interviews.panel (
  interview_id uuid not null references interviews.interviews (id) on delete cascade,
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (interview_id, user_id)
);
create index panel_org_idx on interviews.panel (organization_id);
create index panel_user_idx on interviews.panel (user_id);

-- Same-organization guards ----------------------------------------------------------
create function private.guard_interview_refs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'slots' then
    if not exists (select 1 from hiring.jobs j where j.id = new.job_id and j.organization_id = new.organization_id) then
      raise exception 'Job belongs to another organization.' using errcode = '42501';
    end if;
    if new.step_id is not null and not exists (select 1 from hiring.job_steps s where s.id = new.step_id and s.job_id = new.job_id) then
      raise exception 'That step isn''t part of this job.' using errcode = '42501';
    end if;
  elsif tg_table_name = 'slot_panel' then
    if not exists (select 1 from interviews.slots s where s.id = new.slot_id and s.organization_id = new.organization_id)
       or not exists (select 1 from identity.memberships m where m.user_id = new.user_id and m.organization_id = new.organization_id and m.status = 'active') then
      raise exception 'The panel must be members of this organization.' using errcode = '42501';
    end if;
  elsif tg_table_name = 'panel' then
    if not exists (select 1 from interviews.interviews i where i.id = new.interview_id and i.organization_id = new.organization_id)
       or not exists (select 1 from identity.memberships m where m.user_id = new.user_id and m.organization_id = new.organization_id and m.status = 'active') then
      raise exception 'The panel must be members of this organization.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger slots_guard before insert or update of job_id, step_id on interviews.slots for each row execute function private.guard_interview_refs();
create trigger slot_panel_guard before insert on interviews.slot_panel for each row execute function private.guard_interview_refs();
create trigger panel_guard before insert on interviews.panel for each row execute function private.guard_interview_refs();

-- Row-level security --------------------------------------------------------------------
alter table interviews.slots enable row level security;
alter table interviews.slot_panel enable row level security;
alter table interviews.interviews enable row level security;
alter table interviews.panel enable row level security;

/** Panel members see their own interviews even without interviews.view. */
create function private.on_interview_panel(p_interview_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from interviews.panel p where p.interview_id = p_interview_id and p.user_id = (select auth.uid()));
$$;
grant execute on function private.on_interview_panel(uuid) to authenticated;

create policy slots_read on interviews.slots for select to authenticated
  using (organization_id in (select private.orgs_where('interviews.interviews.view')));
create policy slots_write on interviews.slots for all to authenticated
  using (organization_id in (select private.orgs_where('interviews.interviews.manage')))
  with check (organization_id in (select private.orgs_where('interviews.interviews.manage')));
create policy slot_panel_read on interviews.slot_panel for select to authenticated
  using (organization_id in (select private.orgs_where('interviews.interviews.view')));
create policy slot_panel_write on interviews.slot_panel for all to authenticated
  using (organization_id in (select private.orgs_where('interviews.interviews.manage')))
  with check (organization_id in (select private.orgs_where('interviews.interviews.manage')));

create policy interviews_read on interviews.interviews for select to authenticated
  using (organization_id in (select private.orgs_where('interviews.interviews.view')) or (organization_id in (select private.member_orgs_with_module('interviews')) and private.on_interview_panel(id)));
create policy interviews_update on interviews.interviews for update to authenticated
  using (organization_id in (select private.orgs_where('interviews.interviews.manage')))
  with check (organization_id in (select private.orgs_where('interviews.interviews.manage')));
create policy panel_read on interviews.panel for select to authenticated
  using (organization_id in (select private.orgs_where('interviews.interviews.view')) or (user_id = (select auth.uid()) and organization_id in (select private.member_orgs_with_module('interviews'))));

revoke all on all tables in schema interviews from anon, authenticated;
grant select on all tables in schema interviews to authenticated;
grant insert, update, delete on interviews.slots, interviews.slot_panel to authenticated;
-- Status changes after the interview; booking and releasing go through the functions below.
grant update (status, notes) on interviews.interviews to authenticated;
grant all on all tables in schema interviews to service_role;

-- Booking ---------------------------------------------------------------------------------

/**
 * Books an open slot for an interview awaiting a time (the candidate's pick).
 * Locks the slot, so a second booking of the same slot fails with 23505.
 * Service role only: the caller has checked the candidate's link.
 */
create function interviews.book_slot(p_interview_id uuid, p_slot_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_interview interviews.interviews;
  v_slot interviews.slots;
begin
  select * into v_interview from interviews.interviews where id = p_interview_id for update;
  if not found or v_interview.status <> 'awaiting_selection' then
    raise exception 'This interview isn''t waiting for a time.' using errcode = 'P0002';
  end if;
  select * into v_slot from interviews.slots where id = p_slot_id for update;
  if not found or v_slot.organization_id <> v_interview.organization_id or v_slot.job_id <> v_interview.job_id
     or (v_slot.step_id is not null and v_slot.step_id is distinct from v_interview.step_id) then
    raise exception 'Slot not found.' using errcode = 'P0002';
  end if;
  if v_slot.status <> 'open' or v_slot.starts_at <= now() then
    raise exception 'Someone else just took that time. Choose another.' using errcode = '23505';
  end if;

  update interviews.slots set status = 'booked' where id = v_slot.id;
  update interviews.interviews
  set status = 'scheduled', slot_id = v_slot.id, starts_at = v_slot.starts_at, ends_at = v_slot.ends_at, mode = v_slot.mode,
      location = v_slot.location, meeting_url = v_slot.meeting_url, instructions = v_slot.instructions, ics_sequence = ics_sequence + 1
  where id = v_interview.id;
  delete from interviews.panel where interview_id = v_interview.id;
  insert into interviews.panel (interview_id, organization_id, user_id)
  select v_interview.id, v_interview.organization_id, sp.user_id from interviews.slot_panel sp where sp.slot_id = v_slot.id;
end;
$$;
revoke execute on function interviews.book_slot(uuid, uuid) from public, anon, authenticated;
grant execute on function interviews.book_slot(uuid, uuid) to service_role;

/**
 * Frees an interview's slot: postpones it (back to awaiting a time) or
 * cancels it. Returns the interview's previous status. RLS applies to the
 * interview (interviews.interviews.manage); the slot is reopened here.
 */
create function interviews.release(p_interview_id uuid, p_cancel boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v interviews.interviews;
begin
  select * into v from interviews.interviews where id = p_interview_id for update;
  if not found then
    raise exception 'Interview not found.' using errcode = 'P0002';
  end if;
  if (select auth.uid()) is not null and v.organization_id not in (select private.orgs_where('interviews.interviews.manage')) then
    raise exception 'You can''t change interviews here.' using errcode = '42501';
  end if;
  if v.status not in ('awaiting_selection', 'scheduled') then
    raise exception 'This interview is already over.' using errcode = '22023';
  end if;
  if v.slot_id is not null then
    update interviews.slots set status = 'open' where id = v.slot_id and status = 'booked';
  end if;
  update interviews.interviews
  set status = case when p_cancel then 'cancelled' else 'awaiting_selection' end,
      slot_id = case when p_cancel then slot_id else null end,
      starts_at = case when p_cancel then starts_at else null end,
      ends_at = case when p_cancel then ends_at else null end,
      ics_sequence = ics_sequence + 1
  where id = v.id;
  if not p_cancel then
    delete from interviews.panel where interview_id = v.id;
  end if;
  return v.status;
end;
$$;
revoke execute on function interviews.release(uuid, boolean) from public, anon;
grant execute on function interviews.release(uuid, boolean) to authenticated, service_role;
