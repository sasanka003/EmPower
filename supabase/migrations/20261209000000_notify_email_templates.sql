-- notify: email templates. Any module sends them (hiring steps, interviews,
-- the mailbox) through notify's system code; staff with
-- notify.templates.manage write them. Rich-text bodies are sanitized by the
-- service before they are stored (packages/email/src/template.ts).

create table notify.email_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references platform.organizations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  subject text not null check (char_length(subject) between 1 and 300),
  body text not null check (char_length(body) between 1 and 200000),
  format text not null default 'text' check (format in ('text', 'html')),
  -- The id this template had in the starter kit it came from, so other modules'
  -- imports (workflow steps) can find it. Null for templates made here.
  kit_ref text check (char_length(kit_ref) <= 100),
  revision integer not null default 1 check (revision > 0),
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id)
);
create unique index email_templates_kit_ref_idx on notify.email_templates (organization_id, kit_ref) where kit_ref is not null;
create index email_templates_org_name_idx on notify.email_templates (organization_id, lower(name), id);
create index email_templates_created_by_idx on notify.email_templates (created_by);
create index email_templates_updated_by_idx on notify.email_templates (updated_by);
create trigger email_templates_updated_at before update on notify.email_templates
  for each row execute function private.set_updated_at();

alter table notify.email_templates enable row level security;
-- Every member may read them (to pick one for a workflow step or a reply); writing needs the permission.
create policy email_templates_read on notify.email_templates for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy email_templates_insert on notify.email_templates for insert to authenticated
  with check (organization_id in (select private.orgs_where('notify.templates.manage')) and created_by = (select auth.uid()));
create policy email_templates_update on notify.email_templates for update to authenticated
  using (organization_id in (select private.orgs_where('notify.templates.manage')))
  with check (organization_id in (select private.orgs_where('notify.templates.manage')));
create policy email_templates_delete on notify.email_templates for delete to authenticated
  using (organization_id in (select private.orgs_where('notify.templates.manage')));

revoke all on notify.email_templates from anon, authenticated;
grant select, delete on notify.email_templates to authenticated;
grant insert (organization_id, name, subject, body, format, created_by, updated_by) on notify.email_templates to authenticated;
grant update (name, subject, body, format, revision, updated_by) on notify.email_templates to authenticated;
