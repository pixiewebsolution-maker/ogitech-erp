-- Crews, availability and tasks. Rules enforced here, not in the app:
--   * crews and members belong to a project and its region; people from other regions cannot be assigned
--   * only active employees can be assigned (on leave, suspended or left = refused)
--   * nobody is in two crews on overlapping dates unless a manager (crew.override) records a reason; the override is audited
--   * crew changes only while the project is planning or in progress
--   * a task can only go to an active member of a crew on that project; the assignee moves it
--     assigned -> accepted -> in progress -> completed, and only managers can cancel

create table crews (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  region_id   uuid not null references regions(id),
  name        text not null check (length(trim(name)) >= 2),
  notes       text,
  created_by  text,
  created_at  timestamptz not null default now(),
  unique (project_id, name)
);
create index crews_project_idx on crews (project_id);

create table crew_members (
  id              uuid primary key default gen_random_uuid(),
  crew_id         uuid not null references crews(id) on delete cascade,
  project_id      uuid not null references projects(id) on delete cascade,
  region_id       uuid not null references regions(id),
  employee_id     uuid not null references employees(id),
  project_role    text not null check (length(trim(project_role)) >= 2),
  responsibility  text,
  period          daterange not null check (not isempty(period) and not lower_inf(period) and not upper_inf(period)),
  override_reason text,
  override_by     text,
  released_at     timestamptz,
  created_by      text,
  created_at      timestamptz not null default now()
);
create index crew_members_employee_idx on crew_members (employee_id) where released_at is null;
create index crew_members_project_idx on crew_members (project_id);
create index crew_members_period_idx on crew_members using gist (employee_id, period) where released_at is null;
create unique index crew_members_one_leader on crew_members (crew_id) where project_role = 'Team leader' and released_at is null;

create table tasks (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references projects(id) on delete cascade,
  region_id       uuid not null references regions(id),
  line_no         integer,
  title           text not null check (length(trim(title)) >= 3),
  instructions    text,
  assignee_id     uuid not null references employees(id),
  status          text not null default 'assigned' check (status in ('assigned','accepted','in_progress','completed','cancelled')),
  due_on          date,
  accepted_at     timestamptz,
  started_at      timestamptz,
  completed_at    timestamptz,
  completion_note text,
  created_by      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (project_id, line_no) references project_services (project_id, line_no)
);
create index tasks_assignee_idx on tasks (assignee_id, status);
create index tasks_project_idx on tasks (project_id);
create index tasks_region_due_idx on tasks (region_id, due_on) where status not in ('completed','cancelled');

-- ================================================================ triggers
create function app.crews_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare p record;
begin
  select region_id, status into p from projects where id = new.project_id;
  if p.region_id is null then raise exception 'unknown project'; end if;
  if tg_op = 'INSERT' then
    if p.status not in ('planning','in_progress') then raise exception 'crews can be created only while the project is planning or in progress'; end if;
    new.region_id := p.region_id; new.created_by := app.uid();
  elsif new.project_id <> old.project_id or new.region_id <> old.region_id then
    raise exception 'a crew cannot move to another project';
  end if;
  return new;
end $$;
create trigger crews_before_write before insert or update on crews for each row execute function app.crews_before_write();

create function app.crew_members_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare c record; e record; clash record;
begin
  if tg_op = 'UPDATE' then
    if new.crew_id <> old.crew_id or new.employee_id <> old.employee_id or new.period <> old.period or new.project_id <> old.project_id
       or new.override_reason is distinct from old.override_reason or new.override_by is distinct from old.override_by then
      raise exception 'an assignment cannot be moved; release it and add a new one';
    end if;
    if old.released_at is not null and new.released_at is distinct from old.released_at then raise exception 'a released assignment cannot be changed'; end if;
    return new;
  end if;

  select cr.project_id, cr.region_id, p.status, p.project_code into c from crews cr join projects p on p.id = cr.project_id where cr.id = new.crew_id;
  if c.project_id is null then raise exception 'unknown crew'; end if;
  if c.status not in ('planning','in_progress') then raise exception 'people can be assigned only while the project is planning or in progress'; end if;
  new.project_id := c.project_id; new.region_id := c.region_id; new.created_by := app.uid();

  select full_name, region_id, status into e from employees where id = new.employee_id;
  if e.region_id is null then raise exception 'unknown employee'; end if;
  if e.region_id <> c.region_id then raise exception 'this employee belongs to another region'; end if;
  if e.status <> 'active' then raise exception 'this employee is not active (on leave, suspended or has left)'; end if;

  -- serialise concurrent assignments of the same person so two requests cannot both pass the overlap check
  perform pg_advisory_xact_lock(hashtextextended(new.employee_id::text, 0));
  select p.project_code, cm.period into clash
    from crew_members cm join projects p on p.id = cm.project_id
   where cm.employee_id = new.employee_id and cm.released_at is null and cm.period && new.period limit 1;
  if clash.project_code is not null then
    if new.override_reason is null or length(trim(new.override_reason)) < 5 then
      raise exception 'already assigned to % from % to %; a manager can double-assign with a recorded reason',
        clash.project_code, lower(clash.period), upper(clash.period) - 1;
    end if;
    if not app.has_perm('crew.override', new.region_id) then raise exception 'only a manager may authorise a double assignment'; end if;
    new.override_by := app.uid();
  else
    new.override_reason := null; new.override_by := null;
  end if;
  return new;
end $$;
create trigger crew_members_before_write before insert or update on crew_members for each row execute function app.crew_members_before_write();

create function app.crew_members_after_insert() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare u text; code text;
begin
  u := app.employee_user(new.employee_id);
  select project_code into code from projects where id = new.project_id;
  if u is not null then
    perform app.notify(u, null, 'crew.assigned', 'You are assigned to ' || code,
      new.project_role || ', ' || lower(new.period)::text || ' to ' || (upper(new.period) - 1)::text, 'project', new.project_id::text);
  end if;
  return null;
end $$;
create trigger crew_members_after_insert after insert on crew_members for each row execute function app.crew_members_after_insert();

create function app.tasks_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare p record; manager boolean; me boolean;
begin
  if tg_op = 'INSERT' then
    select region_id, status into p from projects where id = new.project_id;
    if p.region_id is null then raise exception 'unknown project'; end if;
    if p.status not in ('planning','in_progress') then raise exception 'tasks can be created only while the project is planning or in progress'; end if;
    new.region_id := p.region_id; new.created_by := app.uid();
    new.status := 'assigned'; new.accepted_at := null; new.started_at := null; new.completed_at := null;
    if not exists (select 1 from crew_members cm where cm.project_id = new.project_id and cm.employee_id = new.assignee_id and cm.released_at is null
                     and (new.due_on is null or cm.period @> new.due_on)) then
      raise exception 'the assignee is not in a crew on this project%', case when new.due_on is null then '' else ' on the due date' end;
    end if;
    return new;
  end if;

  if new.project_id <> old.project_id or new.region_id <> old.region_id or new.assignee_id <> old.assignee_id
     or new.line_no is distinct from old.line_no or new.created_by is distinct from old.created_by then
    raise exception 'a task cannot be moved or reassigned; cancel it and create a new one';
  end if;
  manager := app.has_perm('crew.manage', old.region_id);
  me := app.employee_user(old.assignee_id) = app.uid();
  if old.status in ('completed','cancelled') and (new.status <> old.status or new.completion_note is distinct from old.completion_note) then
    raise exception 'a % task cannot be changed', old.status;
  end if;
  if new.status <> old.status then
    if (old.status, new.status) not in (('assigned','accepted'), ('accepted','in_progress'), ('in_progress','completed'),
        ('assigned','cancelled'), ('accepted','cancelled'), ('in_progress','cancelled')) then
      raise exception 'a task cannot move from % to %', old.status, new.status;
    end if;
    if new.status = 'cancelled' and not manager then raise exception 'only a manager can cancel a task'; end if;
    if new.status <> 'cancelled' and not (me or manager) then raise exception 'only the assignee can update this task'; end if;
    if new.status = 'accepted' then new.accepted_at := now(); end if;
    if new.status = 'in_progress' then new.started_at := now(); end if;
    if new.status = 'completed' then
      new.completed_at := now();
      if new.completion_note is null or length(trim(new.completion_note)) < 3 then raise exception 'add a completion note'; end if;
    end if;
  end if;
  if not manager and (new.title <> old.title or new.instructions is distinct from old.instructions or new.due_on is distinct from old.due_on) then
    raise exception 'only a manager can edit the task details';
  end if;
  return new;
end $$;
create trigger tasks_before_write before insert or update on tasks for each row execute function app.tasks_before_write();
create trigger tasks_touch before update on tasks for each row execute function app.touch_updated_at();

create function app.tasks_after_insert() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare u text; code text;
begin
  u := app.employee_user(new.assignee_id);
  select project_code into code from projects where id = new.project_id;
  if u is not null then
    perform app.notify(u, null, 'task.assigned', 'New task: ' || new.title, code || coalesce(', due ' || new.due_on::text, ''), 'task', new.id::text);
  end if;
  return null;
end $$;
create trigger tasks_after_insert after insert on tasks for each row execute function app.tasks_after_insert();

select app.attach_audit('crews');
select app.attach_audit('crew_members');
select app.attach_audit('tasks');

-- ================================================================ row level security
alter table crews        enable row level security;
alter table crew_members enable row level security;
alter table tasks        enable row level security;

create policy crews_select on crews for select to app_user using (app.has_perm('project.read', region_id));
create policy crews_write  on crews for all    to app_user using (app.has_perm('crew.manage', region_id)) with check (app.has_perm('crew.manage', region_id));
create policy crew_members_select on crew_members for select to app_user using (app.has_perm('project.read', region_id));
create policy crew_members_write  on crew_members for all    to app_user using (app.has_perm('crew.manage', region_id)) with check (app.has_perm('crew.manage', region_id));

-- managers and QA see every task of the region; everyone else only their own
create policy tasks_select on tasks for select to app_user using (
  app.has_perm('crew.manage', region_id) or app.has_perm('report.read', region_id)
  or (app.has_perm('task.read', region_id) and app.employee_user(assignee_id) = app.uid()));
create policy tasks_insert on tasks for insert to app_user with check (app.has_perm('crew.manage', region_id));
create policy tasks_update on tasks for update to app_user
  using (app.has_perm('crew.manage', region_id) or (app.has_perm('task.update', region_id) and app.employee_user(assignee_id) = app.uid()))
  with check (true);
create policy tasks_delete on tasks for delete to app_user using (app.has_perm('crew.manage', region_id) and status = 'assigned');
