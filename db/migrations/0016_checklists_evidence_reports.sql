-- Checklists, photo evidence and service reports. Rules enforced here:
--   * a checklist template is editable only while it is a draft; approving it freezes it (changes = a new version)
--   * assigning a task with a checklist snapshots the template into the task, so later edits never change old work
--   * answers are validated by item type, results (pass / fail) are computed by the database, a fail needs a remark
--   * a task with a checklist cannot be completed until every required item is answered and every required photo exists
--   * evidence belongs to a task (and its employee and project), and can be added or removed only while the task is open
--   * a report is prepared from a completed task, frozen as a snapshot when submitted, approved or rejected by QA/QC
--     (never by its own submitter), immutable once approved, and only an approved report can be released to the client

-- ================================================================ templates
create table checklist_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) >= 3),
  description text,
  version     integer not null default 1 check (version >= 1),
  status      text not null default 'draft' check (status in ('draft','approved','retired')),
  is_sample   boolean not null default false,
  created_by  text,
  approved_at timestamptz,
  created_at  timestamptz not null default now(),
  unique (name, version)
);

create table checklist_items (
  id          uuid primary key default gen_random_uuid(),
  template_id uuid not null references checklist_templates(id) on delete cascade,
  sort_order  integer not null default 0,
  section     text not null default 'General' check (length(trim(section)) >= 1),
  label       text not null check (length(trim(label)) >= 3),
  type        text not null check (type in ('check','pass_fail','measurement','text','select','photo')),
  unit        text,
  min_value   numeric,
  max_value   numeric,
  options     text[],
  required    boolean not null default true,
  check (min_value is null or max_value is null or min_value <= max_value),
  check (type <> 'select' or (options is not null and array_length(options, 1) >= 2))
);
create index checklist_items_template_idx on checklist_items (template_id, sort_order);

alter table tasks add column template_id uuid references checklist_templates(id);

create function app.can_manage_templates() returns boolean
  language sql stable security definer set search_path = public, pg_temp as $$
  select app.uid() is null or app.has_perm_any('checklist.template.manage') $$;

create function app.templates_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'draft'; new.approved_at := null; new.created_by := app.uid();
    return new;
  end if;
  if new.name <> old.name or new.version <> old.version or new.is_sample <> old.is_sample then
    if old.status <> 'draft' then raise exception 'an approved checklist cannot be renamed; make a new version'; end if;
  end if;
  if new.status <> old.status then
    if (old.status, new.status) not in (('draft','approved'), ('approved','retired')) then raise exception 'a checklist cannot move from % to %', old.status, new.status; end if;
    if new.status = 'approved' then
      if not exists (select 1 from checklist_items where template_id = old.id) then raise exception 'add at least one item before approving'; end if;
      new.approved_at := now();
    end if;
  elsif old.status = 'retired' then
    raise exception 'a retired checklist cannot be changed';
  end if;
  return new;
end $$;
create trigger templates_before_write before insert or update on checklist_templates for each row execute function app.templates_before_write();

create function app.items_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare st text; tid uuid := coalesce(new.template_id, old.template_id);
begin
  select status into st from checklist_templates where id = tid;
  if st is null then return coalesce(new, old); end if;     -- parent already deleted (cascade)
  if st <> 'draft' then raise exception 'an approved checklist cannot be edited; make a new version'; end if;
  return coalesce(new, old);
end $$;
create trigger items_guard before insert or update or delete on checklist_items for each row execute function app.items_guard();

-- ================================================================ instances, responses, evidence
create table checklist_instances (
  id               uuid primary key default gen_random_uuid(),
  task_id          uuid not null unique references tasks(id) on delete cascade,
  project_id       uuid not null references projects(id) on delete cascade,
  region_id        uuid not null references regions(id),
  template_id      uuid not null references checklist_templates(id),
  template_name    text not null,
  template_version integer not null,
  snapshot         jsonb not null,
  created_at       timestamptz not null default now()
);

create table checklist_responses (
  id          uuid primary key default gen_random_uuid(),
  instance_id uuid not null references checklist_instances(id) on delete cascade,
  project_id  uuid not null references projects(id) on delete cascade,
  region_id   uuid not null references regions(id),
  item_id     uuid not null,
  value       text,
  result      text check (result in ('pass','fail','na')),
  remarks     text,
  recorded_by text,
  recorded_at timestamptz not null default now(),
  unique (instance_id, item_id)
);

create table evidence (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references tasks(id) on delete cascade,
  project_id  uuid not null references projects(id) on delete cascade,
  region_id   uuid not null references regions(id),
  employee_id uuid not null references employees(id),
  item_id     uuid,
  file_id     uuid not null unique references files(id) on delete restrict,
  phase       text not null default 'during' check (phase in ('before','during','after','equipment','other')),
  caption     text,
  captured_at timestamptz not null default now(),
  created_by  text
);
create index evidence_task_idx on evidence (task_id);

create function app.task_assignee_user(p_task uuid) returns text
  language sql stable security definer set search_path = public, pg_temp as $$
  select e.user_id from tasks t join employees e on e.id = t.assignee_id where t.id = p_task $$;

-- tasks: pick an approved checklist, snapshot it, and hold completion until it is done
create function app.tasks_template_check() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.template_id is not null and not exists (select 1 from checklist_templates where id = new.template_id and status = 'approved') then
    raise exception 'choose an approved checklist';
  end if;
  return new;
end $$;
create trigger tasks_template_check before insert on tasks for each row execute function app.tasks_template_check();

create function app.tasks_make_instance() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare t checklist_templates;
begin
  if new.template_id is null then return null; end if;
  select * into t from checklist_templates where id = new.template_id;
  insert into checklist_instances (task_id, project_id, region_id, template_id, template_name, template_version, snapshot)
  select new.id, new.project_id, new.region_id, t.id, t.name, t.version,
         coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'sort', i.sort_order, 'section', i.section, 'label', i.label, 'type', i.type, 'unit', i.unit,
                  'min', i.min_value, 'max', i.max_value, 'options', to_jsonb(i.options), 'required', i.required) order by i.sort_order, i.label), '[]'::jsonb)
    from checklist_items i where i.template_id = t.id;
  return null;
end $$;
create trigger tasks_make_instance after insert on tasks for each row execute function app.tasks_make_instance();

create function app.tasks_checklist_gate() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare inst checklist_instances; missing integer; nophoto text;
begin
  if new.status = 'completed' and old.status <> 'completed' then
    select * into inst from checklist_instances where task_id = new.id;
    if inst.id is not null then
      select count(*) into missing from jsonb_array_elements(inst.snapshot) e
       where (e->>'required')::boolean and e->>'type' <> 'photo'
         and not exists (select 1 from checklist_responses r where r.instance_id = inst.id and r.item_id = (e->>'id')::uuid);
      if missing > 0 then raise exception 'checklist incomplete: % required % still to answer', missing, case when missing = 1 then 'item' else 'items' end; end if;
      select e->>'label' into nophoto from jsonb_array_elements(inst.snapshot) e
       where (e->>'required')::boolean and e->>'type' = 'photo'
         and not exists (select 1 from evidence v where v.task_id = new.id and v.item_id = (e->>'id')::uuid) limit 1;
      if nophoto is not null then raise exception 'checklist incomplete: a photo is required for "%"', nophoto; end if;
    end if;
  end if;
  return new;
end $$;
create trigger tasks_checklist_gate before update on tasks for each row execute function app.tasks_checklist_gate();

create function app.responses_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare inst checklist_instances; item jsonb; tstatus text; typ text; num numeric; mn numeric; mx numeric;
begin
  if tg_op = 'UPDATE' and (new.instance_id <> old.instance_id or new.item_id <> old.item_id) then raise exception 'an answer cannot be moved to another item'; end if;
  select * into inst from checklist_instances where id = new.instance_id;
  if inst.id is null then raise exception 'unknown checklist'; end if;
  select status into tstatus from tasks where id = inst.task_id;
  if tstatus = 'assigned' then raise exception 'accept the task before answering its checklist'; end if;
  if tstatus in ('completed','cancelled') then raise exception 'the task is % and its checklist is closed', tstatus; end if;
  select e into item from jsonb_array_elements(inst.snapshot) e where e->>'id' = new.item_id::text;
  if item is null then raise exception 'this item is not on the checklist'; end if;
  new.project_id := inst.project_id; new.region_id := inst.region_id; new.recorded_by := app.uid(); new.recorded_at := now();
  new.value := nullif(trim(coalesce(new.value, '')), ''); new.remarks := nullif(trim(coalesce(new.remarks, '')), '');
  typ := item->>'type';
  if typ = 'photo' then raise exception 'a photo item is answered by uploading a photo'; end if;
  if new.value is null then raise exception 'give an answer'; end if;
  if typ = 'check' then
    if new.value not in ('yes','no') then raise exception 'answer yes or no'; end if;
    new.result := case when new.value = 'yes' then 'pass' else 'fail' end;
  elsif typ = 'pass_fail' then
    if new.value not in ('pass','fail','na') then raise exception 'answer pass, fail or not applicable'; end if;
    new.result := new.value;
  elsif typ = 'measurement' then
    if new.value !~ '^-?[0-9]{1,9}(\.[0-9]{1,4})?$' then raise exception 'enter the reading as a number'; end if;
    num := new.value::numeric; mn := nullif(item->>'min', '')::numeric; mx := nullif(item->>'max', '')::numeric;
    new.result := case when (mn is not null and num < mn) or (mx is not null and num > mx) then 'fail' else 'pass' end;
  elsif typ = 'select' then
    if not (item->'options') @> to_jsonb(new.value) then raise exception 'choose one of the listed options'; end if;
    new.result := null;
  else
    if length(new.value) > 1000 then raise exception 'the answer is too long'; end if;
    new.result := null;
  end if;
  if new.result = 'fail' and new.remarks is null then raise exception 'explain a failed item in the remarks'; end if;
  return new;
end $$;
create trigger responses_before_write before insert or update on checklist_responses for each row execute function app.responses_before_write();

create function app.evidence_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; inst checklist_instances;
begin
  if tg_op = 'DELETE' then
    select status into t from tasks where id = old.task_id;
    if t.status in ('completed','cancelled') then raise exception 'evidence of a % task cannot be removed', t.status; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if new.task_id <> old.task_id or new.file_id <> old.file_id or new.item_id is distinct from old.item_id or new.employee_id <> old.employee_id then raise exception 'evidence cannot be moved'; end if;
    return new;
  end if;
  select project_id, region_id, assignee_id, status into t from tasks where id = new.task_id;
  if t.project_id is null then raise exception 'unknown task'; end if;
  if t.status not in ('accepted','in_progress') then raise exception 'evidence can be added only while the task is accepted or in progress'; end if;
  new.project_id := t.project_id; new.region_id := t.region_id; new.employee_id := t.assignee_id; new.created_by := app.uid();
  if new.item_id is not null then
    select * into inst from checklist_instances where task_id = new.task_id;
    if inst.id is null or not exists (select 1 from jsonb_array_elements(inst.snapshot) e where e->>'id' = new.item_id::text) then raise exception 'this item is not on the checklist'; end if;
  end if;
  return new;
end $$;
create trigger evidence_before_write before insert or update or delete on evidence for each row execute function app.evidence_before_write();

-- ================================================================ reports
create table reports (
  id             uuid primary key default gen_random_uuid(),
  report_no      text not null unique,
  task_id        uuid not null unique references tasks(id) on delete cascade,
  project_id     uuid not null references projects(id) on delete cascade,
  region_id      uuid not null references regions(id),
  version        integer not null default 1,
  status         text not null default 'draft' check (status in ('draft','submitted','approved','rejected')),
  title          text not null check (length(trim(title)) >= 3),
  summary        text,
  data           jsonb,
  submitted_by   text,
  submitted_at   timestamptz,
  reviewed_by    text,
  reviewed_at    timestamptz,
  review_comment text,
  released       boolean not null default false,
  released_at    timestamptz,
  is_sample      boolean not null default false,
  created_by     text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index reports_region_status_idx on reports (region_id, status);
create index reports_project_idx on reports (project_id);

create function app.report_snapshot(p_task uuid) returns jsonb
  language plpgsql stable security definer set search_path = public, pg_temp as $$
declare out jsonb; inst checklist_instances;
begin
  select * into inst from checklist_instances where task_id = p_task;
  select jsonb_build_object(
    'project', jsonb_build_object('code', p.project_code, 'title', p.title, 'site', p.site_location, 'client', c.name, 'region', rg.name),
    'task', jsonb_build_object('title', t.title, 'instructions', t.instructions, 'assignee', e.full_name, 'due_on', t.due_on,
                               'started_at', t.started_at, 'completed_at', t.completed_at, 'note', t.completion_note,
                               'service', (select ps.service_code || ' ' || s.name from project_services ps join services s on s.code = ps.service_code where ps.project_id = t.project_id and ps.line_no = t.line_no)),
    'evidence', coalesce((select jsonb_agg(jsonb_build_object('file_id', v.file_id, 'caption', v.caption, 'phase', v.phase, 'at', v.captured_at,
                                'item', (select x->>'label' from jsonb_array_elements(inst.snapshot) x where x->>'id' = v.item_id::text)) order by v.captured_at)
                            from evidence v where v.task_id = t.id), '[]'::jsonb))
    into out
    from tasks t join projects p on p.id = t.project_id join clients c on c.id = p.client_id join regions rg on rg.id = t.region_id join employees e on e.id = t.assignee_id
   where t.id = p_task;
  if inst.id is not null then
    out := out || jsonb_build_object('checklist', jsonb_build_object('name', inst.template_name, 'version', inst.template_version,
      'items', (select coalesce(jsonb_agg(jsonb_build_object('section', x->>'section', 'label', x->>'label', 'type', x->>'type', 'unit', x->>'unit',
                       'min', x->'min', 'max', x->'max', 'value', r.value, 'result', r.result, 'remarks', r.remarks) order by (x->>'sort')::int, x->>'label'), '[]'::jsonb)
                  from jsonb_array_elements(inst.snapshot) x left join checklist_responses r on r.instance_id = inst.id and r.item_id = (x->>'id')::uuid),
      'passed', (select count(*) from checklist_responses where instance_id = inst.id and result = 'pass'),
      'failed', (select count(*) from checklist_responses where instance_id = inst.id and result = 'fail')));
  end if;
  return out;
end $$;

create function app.reports_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; short text; mine boolean; manager boolean;
begin
  if tg_op = 'INSERT' then
    select t2.project_id, t2.region_id, t2.status, t2.assignee_id into t from tasks t2 where t2.id = new.task_id;
    if t.project_id is null then raise exception 'unknown task'; end if;
    if t.status <> 'completed' then raise exception 'a report can be prepared once the task is completed'; end if;
    select short_code into short from regions where id = t.region_id;
    new.project_id := t.project_id; new.region_id := t.region_id; new.created_by := app.uid();
    new.report_no := 'RPT-' || short || '-' || app.yy() || '-' || lpad(app.next_counter('report:' || short || ':' || app.yy())::text, 4, '0');
    new.status := 'draft'; new.version := 1; new.data := null; new.submitted_by := null; new.submitted_at := null;
    new.reviewed_by := null; new.reviewed_at := null; new.review_comment := null; new.released := false; new.released_at := null;
    return new;
  end if;

  if new.task_id <> old.task_id or new.project_id <> old.project_id or new.report_no <> old.report_no or new.region_id <> old.region_id then
    raise exception 'report identity is immutable';
  end if;
  manager := app.has_perm('crew.manage', old.region_id);
  mine := app.task_assignee_user(old.task_id) = app.uid();

  -- release is the only change allowed on an approved report
  if old.status = 'approved' then
    if new.status <> 'approved' or new.title <> old.title or new.summary is distinct from old.summary or new.data is distinct from old.data or new.version <> old.version then
      raise exception 'an approved report cannot be changed';
    end if;
    if new.released <> old.released then
      if not app.has_perm('project.manage', old.region_id) then raise exception 'only a manager can release a report to the client'; end if;
      new.released_at := case when new.released then now() else null end;
    end if;
    return new;
  end if;
  if new.released <> old.released then raise exception 'only an approved report can be released to the client'; end if;
  new.data := old.data;                                                    -- the snapshot is written only by submitting

  if new.status = old.status then
    if old.status = 'submitted' and (new.title <> old.title or new.summary is distinct from old.summary) then raise exception 'a submitted report is with QA/QC and cannot be edited'; end if;
    if not (mine or manager) and (new.title <> old.title or new.summary is distinct from old.summary) then raise exception 'only the person who did the work can edit the report'; end if;
    return new;
  end if;

  if (old.status, new.status) in (('draft','submitted'), ('rejected','submitted')) then
    if not (mine or manager) then raise exception 'only the person who did the work can submit the report'; end if;
    if new.summary is null or length(trim(new.summary)) < 10 then raise exception 'write a summary of the work before submitting'; end if;
    new.data := app.report_snapshot(old.task_id);
    new.submitted_by := app.uid(); new.submitted_at := now();
    if old.status = 'rejected' then new.version := old.version + 1; end if;
    return new;
  elsif (old.status, new.status) in (('submitted','approved'), ('submitted','rejected')) then
    if not app.has_perm('report.approve', old.region_id) then raise exception 'only QA/QC can approve or reject a report'; end if;
    if old.submitted_by = app.uid() then raise exception 'a report must be reviewed by someone other than its submitter'; end if;
    if new.status = 'rejected' and (new.review_comment is null or length(trim(new.review_comment)) < 5) then raise exception 'say what must be corrected'; end if;
    new.reviewed_by := app.uid(); new.reviewed_at := now();
    return new;
  end if;
  raise exception 'a report cannot move from % to %', old.status, new.status;
end $$;
create trigger reports_before_write before insert or update on reports for each row execute function app.reports_before_write();
create trigger reports_touch before update on reports for each row execute function app.touch_updated_at();

create function app.reports_after_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare code text;
begin
  select project_code into code from projects where id = new.project_id;
  if tg_op = 'UPDATE' and new.status = 'submitted' and old.status <> 'submitted' then
    perform app.notify(ur.user_id, null, 'report.submitted', 'Report to review: ' || new.report_no, code || ' · ' || new.title, 'report', new.id::text)
      from (select distinct ur.user_id from user_roles ur join roles r on r.id = ur.role_id where ur.region_id = new.region_id and r.key = 'qaqc_engineer') ur;
  elsif tg_op = 'UPDATE' and new.status in ('approved','rejected') and old.status = 'submitted' and new.submitted_by is not null then
    perform app.notify(new.submitted_by, null, 'report.' || new.status, 'Report ' || new.status || ': ' || new.report_no, coalesce(new.review_comment, code), 'report', new.id::text);
  end if;
  return null;
end $$;
create trigger reports_after_write after insert or update on reports for each row execute function app.reports_after_write();

create function app.file_in_released_report(p_file uuid) returns boolean
  language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from evidence e join reports r on r.task_id = e.task_id join projects p on p.id = r.project_id
                  where e.file_id = p_file and r.released and r.status = 'approved' and p.client_id = app.current_client_id()) $$;

select app.attach_audit('checklist_templates');
select app.attach_audit('checklist_items');
select app.attach_audit('checklist_responses');
select app.attach_audit('evidence');
select app.attach_audit('reports');

-- ================================================================ row level security
alter table checklist_templates enable row level security;
alter table checklist_items     enable row level security;
alter table checklist_instances enable row level security;
alter table checklist_responses enable row level security;
alter table evidence            enable row level security;
alter table reports             enable row level security;

create policy templates_select on checklist_templates for select to app_user
  using (app.uid() is not null and (status <> 'draft' or app.can_manage_templates()) and app.current_client_id() is null);
create policy templates_write on checklist_templates for all to app_user using (app.can_manage_templates()) with check (app.can_manage_templates());
create policy items_select on checklist_items for select to app_user using (exists (select 1 from checklist_templates t where t.id = template_id));
create policy items_write on checklist_items for all to app_user using (app.can_manage_templates()) with check (app.can_manage_templates());

create policy instances_select on checklist_instances for select to app_user using (
  app.has_perm('crew.manage', region_id) or app.has_perm('report.read', region_id) or app.task_assignee_user(task_id) = app.uid());

create policy responses_select on checklist_responses for select to app_user using (
  app.has_perm('crew.manage', region_id) or app.has_perm('report.read', region_id) or app.task_assignee_user((select task_id from checklist_instances i where i.id = instance_id)) = app.uid());
create policy responses_write on checklist_responses for all to app_user
  using (app.has_perm('crew.manage', region_id) or (app.has_perm('checklist.complete', region_id) and app.task_assignee_user((select task_id from checklist_instances i where i.id = instance_id)) = app.uid()))
  with check (app.has_perm('crew.manage', region_id) or (app.has_perm('checklist.complete', region_id) and app.task_assignee_user((select task_id from checklist_instances i where i.id = instance_id)) = app.uid()));

create policy evidence_select on evidence for select to app_user using (
  app.has_perm('crew.manage', region_id) or app.has_perm('report.read', region_id) or app.task_assignee_user(task_id) = app.uid());
create policy evidence_write on evidence for all to app_user
  using (app.has_perm('crew.manage', region_id) or (app.has_perm('evidence.upload', region_id) and app.task_assignee_user(task_id) = app.uid()))
  with check (app.has_perm('crew.manage', region_id) or (app.has_perm('evidence.upload', region_id) and app.task_assignee_user(task_id) = app.uid()));

create policy reports_select on reports for select to app_user using (
  app.has_perm('report.read', region_id) or app.has_perm('crew.manage', region_id) or app.task_assignee_user(task_id) = app.uid()
  or (released and status = 'approved' and exists (select 1 from projects p where p.id = project_id and p.client_id = app.current_client_id())));
create policy reports_insert on reports for insert to app_user
  with check (app.has_perm('crew.manage', region_id) or (app.has_perm('report.submit', region_id) and app.task_assignee_user(task_id) = app.uid()));
create policy reports_update on reports for update to app_user
  using (app.has_perm('crew.manage', region_id) or app.has_perm('report.approve', region_id) or app.has_perm('project.manage', region_id)
         or (app.has_perm('report.submit', region_id) and app.task_assignee_user(task_id) = app.uid()))
  with check (true);

-- evidence photos are readable by whoever can read the evidence row, and by the client once the report is released
drop policy files_select on files;
create policy files_select on files for select to app_user
  using (uploaded_by = app.uid()
         or (region_id is not null and app.has_perm(read_perm, region_id))
         or (client_id is not null and client_id = app.current_client_id())
         or exists (select 1 from rfq_attachments a where a.file_id = files.id)
         or exists (select 1 from project_documents d where d.file_id = files.id)
         or exists (select 1 from payment_notices n where n.proof_file_id = files.id)
         or exists (select 1 from asset_certificates c where c.file_id = files.id)
         or exists (select 1 from assets a where a.photo_file_id = files.id)
         or exists (select 1 from employees e where e.photo_file_id = files.id and e.user_id = app.uid())
         or exists (select 1 from employee_documents d where d.file_id = files.id and app.employee_user(d.employee_id) = app.uid())
         or exists (select 1 from evidence v where v.file_id = files.id)
         or app.file_in_released_report(files.id));

grant execute on all functions in schema app to app_user;
