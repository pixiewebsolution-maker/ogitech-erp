-- Phase 1: organisation & people. Departments, designations, authorised headcount, employees, certifications,
-- skills, documents, file registry, transfers, attendance, forced first-login password change.
-- Rules enforced in the database (not only the UI):
--   * authorised headcount per region/designation cannot be exceeded
--   * only holders of employee.transfer may move an employee to another region
--   * employee numbers are generated and immutable
--   * non-HR staff only see their own employee record; files are readable only with the file's read permission

-- ---------------------------------------------------------------- structure
create table departments (
  id          uuid primary key default gen_random_uuid(),
  code        text unique,                       -- EQ-01..EQ-12 mirror the equipment categories; NULL for Management
  name        text not null unique,
  sort_order  integer not null default 0
);

create table designations (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  department_id uuid not null references departments(id),
  role_id       uuid not null references roles(id),      -- default login role for this designation
  sort_order    integer not null default 0
);

create table region_positions (
  region_id       uuid not null references regions(id) on delete cascade,
  designation_id  uuid not null references designations(id) on delete restrict,
  authorised_qty  integer not null check (authorised_qty >= 0),
  primary key (region_id, designation_id)
);

alter table profiles add column must_change_password boolean not null default false;

-- ---------------------------------------------------------------- file registry (used by employees now, evidence later)
create table files (
  id             uuid primary key default gen_random_uuid(),
  region_id      uuid not null references regions(id),
  kind           text not null,
  storage_path   text not null unique,
  original_name  text not null,
  mime           text not null,
  size_bytes     bigint not null check (size_bytes >= 0),
  sha256         text not null,
  read_perm      text not null,                  -- permission (in the file's region) required to read it
  uploaded_by    text references "user"(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index files_region_idx on files (region_id);

-- ---------------------------------------------------------------- employees
create table employees (
  id                   uuid primary key default gen_random_uuid(),
  employee_no          text not null unique,
  user_id              text unique references profiles(user_id) on delete set null,
  full_name            text not null check (length(trim(full_name)) >= 2),
  photo_file_id        uuid references files(id) on delete set null,
  designation_id       uuid not null references designations(id),
  department_id        uuid not null references departments(id),
  region_id            uuid not null references regions(id),
  branch_id            uuid not null references branches(id),
  email                text,
  mobile               text,
  joining_date         date,
  status               text not null default 'active' check (status in ('active','on_leave','suspended','resigned','terminated')),
  reporting_manager_id uuid references employees(id) on delete set null,
  qualifications       text,
  is_sample            boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint employees_manager_not_self check (reporting_manager_id is null or reporting_manager_id <> id)
);
create index employees_region_idx on employees (region_id, status);
create index employees_designation_idx on employees (region_id, designation_id);
create index employees_name_trgm on employees using gin (full_name gin_trgm_ops);

create table employee_certifications (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references employees(id) on delete cascade,
  region_id    uuid not null references regions(id),
  cert_type    text not null,
  level        text,
  cert_number  text,
  issuer       text,
  issued_on    date,
  expires_on   date,
  file_id      uuid references files(id) on delete set null,
  created_at   timestamptz not null default now(),
  check (expires_on is null or issued_on is null or expires_on >= issued_on)
);
create index employee_certs_emp_idx on employee_certifications (employee_id);
create index employee_certs_expiry_idx on employee_certifications (region_id, expires_on);

create table employee_skills (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references employees(id) on delete cascade,
  region_id    uuid not null references regions(id),
  skill        text not null,
  proficiency  text not null default 'competent' check (proficiency in ('basic','competent','advanced','expert')),
  created_at   timestamptz not null default now(),
  unique (employee_id, skill)
);

create table employee_documents (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references employees(id) on delete cascade,
  region_id    uuid not null references regions(id),
  doc_type     text not null,
  title        text not null,
  doc_number   text,
  expires_on   date,
  file_id      uuid not null references files(id) on delete restrict,
  created_at   timestamptz not null default now()
);
create index employee_docs_emp_idx on employee_documents (employee_id);

create table employee_transfers (
  id             uuid primary key default gen_random_uuid(),
  employee_id    uuid not null references employees(id) on delete cascade,
  from_region_id uuid not null references regions(id),
  to_region_id   uuid not null references regions(id),
  region_id      uuid not null references regions(id),     -- destination, for audit/RLS symmetry
  from_branch_id uuid references branches(id),
  to_branch_id   uuid references branches(id),
  effective_date date not null,
  reason         text,
  performed_by   text,
  created_at     timestamptz not null default now(),
  check (from_region_id <> to_region_id)
);
create index employee_transfers_emp_idx on employee_transfers (employee_id, created_at desc);

create table attendance (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references employees(id) on delete cascade,
  region_id    uuid not null references regions(id),
  work_date    date not null,
  check_in     timestamptz,
  check_out    timestamptz,
  source       text not null check (source in ('self','manual')),
  note         text,
  recorded_by  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (employee_id, work_date),
  check (check_out is null or check_in is null or check_out >= check_in)
);
create index attendance_region_date_idx on attendance (region_id, work_date);

-- ---------------------------------------------------------------- helper functions (definer: bypass RLS to resolve ownership)
create function app.employee_region(p_emp uuid) returns uuid
  language sql stable security definer set search_path = public, pg_temp as $$
  select region_id from employees where id = p_emp $$;

create function app.employee_user(p_emp uuid) returns text
  language sql stable security definer set search_path = public, pg_temp as $$
  select user_id from employees where id = p_emp $$;

create function app.today_riyadh() returns date
  language sql stable as $$ select (now() at time zone 'Asia/Riyadh')::date $$;

-- ---------------------------------------------------------------- triggers
-- Child rows take their region from the employee (historical region stays on the row after a transfer).
create function app.set_child_region() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.region_id := app.employee_region(new.employee_id);
  if new.region_id is null then raise exception 'unknown employee'; end if;
  return new;
end $$;
create trigger certs_region before insert on employee_certifications for each row execute function app.set_child_region();
create trigger skills_region before insert on employee_skills for each row execute function app.set_child_region();
create trigger docs_region before insert on employee_documents for each row execute function app.set_child_region();
create trigger attendance_region before insert on attendance for each row execute function app.set_child_region();

create function app.employees_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare reg_short text; reg_code text;
begin
  if tg_op = 'INSERT' then
    if new.employee_no is null or new.employee_no = '' then
      select short_code, code into reg_short, reg_code from regions where id = new.region_id;
      new.employee_no := 'OAG-' || reg_short || '-' || lpad(app.next_counter('emp:' || reg_code)::text, 3, '0');
    end if;
  else
    if new.employee_no <> old.employee_no then raise exception 'employee_no is immutable'; end if;
    if new.region_id <> old.region_id and app.uid() is not null and not app.has_perm('employee.transfer', null) then
      raise exception 'only Super Admin may transfer an employee to another region';
    end if;
  end if;

  -- branch must belong to the employee's region
  if not exists (select 1 from branches b where b.id = new.branch_id and b.region_id = new.region_id) then
    raise exception 'branch does not belong to the selected region';
  end if;

  -- authorised headcount (active, on leave and suspended staff occupy a position)
  if new.status in ('active','on_leave','suspended')
     and (tg_op = 'INSERT' or old.region_id <> new.region_id or old.designation_id <> new.designation_id
          or old.status not in ('active','on_leave','suspended')) then
    perform pg_advisory_xact_lock(hashtextextended(new.region_id::text || new.designation_id::text, 0));
    declare q integer; used integer;
    begin
      select authorised_qty into q from region_positions
       where region_id = new.region_id and designation_id = new.designation_id;
      if q is null then raise exception 'no authorised position for this designation in this region'; end if;
      select count(*) into used from employees
       where region_id = new.region_id and designation_id = new.designation_id
         and status in ('active','on_leave','suspended') and id <> new.id;
      if used >= q then
        raise exception 'authorised headcount reached for this designation in this region (% of %)', used, q;
      end if;
    end;
  end if;
  return new;
end $$;
create trigger employees_before_write before insert or update on employees
  for each row execute function app.employees_before_write();
create trigger employees_touch before update on employees for each row execute function app.touch_updated_at();
create trigger attendance_touch before update on attendance for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------- audit
select app.attach_audit('departments');
select app.attach_audit('designations');
select app.attach_audit('region_positions');
select app.attach_audit('employees');
select app.attach_audit('employee_certifications');
select app.attach_audit('employee_skills');
select app.attach_audit('employee_documents');
select app.attach_audit('employee_transfers');
select app.attach_audit('attendance');
select app.attach_audit('files');

-- ---------------------------------------------------------------- RLS
alter table departments            enable row level security;
alter table designations           enable row level security;
alter table region_positions       enable row level security;
alter table files                  enable row level security;
alter table employees              enable row level security;
alter table employee_certifications enable row level security;
alter table employee_skills        enable row level security;
alter table employee_documents     enable row level security;
alter table employee_transfers     enable row level security;
alter table attendance             enable row level security;

create policy departments_select on departments for select to app_user using (app.uid() is not null);
create policy departments_write  on departments for all to app_user
  using (app.has_perm('region.manage', null)) with check (app.has_perm('region.manage', null));
create policy designations_select on designations for select to app_user using (app.uid() is not null);
create policy designations_write  on designations for all to app_user
  using (app.has_perm('region.manage', null)) with check (app.has_perm('region.manage', null));

create policy region_positions_select on region_positions for select to app_user using (app.can_access_region(region_id));
create policy region_positions_write  on region_positions for all to app_user
  using (app.has_perm('region.manage', null)) with check (app.has_perm('region.manage', null));

-- employees: HR staff of the region (employee.read) see everyone; everybody else only their own record
create policy employees_select on employees for select to app_user
  using (user_id = app.uid() or app.has_perm('employee.read', region_id));
create policy employees_insert on employees for insert to app_user
  with check (app.has_perm('employee.manage', region_id));
create policy employees_update on employees for update to app_user
  using (app.has_perm('employee.manage', region_id)) with check (app.has_perm('employee.manage', region_id));
create policy employees_delete on employees for delete to app_user
  using (app.has_perm('employee.manage', region_id) and app.has_perm('employee.transfer', null));

create policy certs_select on employee_certifications for select to app_user
  using (app.employee_user(employee_id) = app.uid() or app.has_perm('employee.read', app.employee_region(employee_id)));
create policy certs_write on employee_certifications for all to app_user
  using (app.has_perm('employee.manage', app.employee_region(employee_id)))
  with check (app.has_perm('employee.manage', app.employee_region(employee_id)));

create policy skills_select on employee_skills for select to app_user
  using (app.employee_user(employee_id) = app.uid() or app.has_perm('employee.read', app.employee_region(employee_id)));
create policy skills_write on employee_skills for all to app_user
  using (app.has_perm('employee.manage', app.employee_region(employee_id)))
  with check (app.has_perm('employee.manage', app.employee_region(employee_id)));

create policy docs_select on employee_documents for select to app_user
  using (app.employee_user(employee_id) = app.uid() or app.has_perm('employee.documents', app.employee_region(employee_id)));
create policy docs_write on employee_documents for all to app_user
  using (app.has_perm('employee.documents', app.employee_region(employee_id)))
  with check (app.has_perm('employee.documents', app.employee_region(employee_id)));

create policy transfers_select on employee_transfers for select to app_user
  using (app.has_perm('employee.read', from_region_id) or app.has_perm('employee.read', to_region_id)
         or app.employee_user(employee_id) = app.uid());
create policy transfers_insert on employee_transfers for insert to app_user
  with check (app.has_perm('employee.transfer', null));

create policy attendance_select on attendance for select to app_user
  using (app.employee_user(employee_id) = app.uid()
         or app.has_perm('attendance.read', region_id) or app.has_perm('attendance.manage', region_id));
create policy attendance_manage on attendance for all to app_user
  using (app.has_perm('attendance.manage', region_id)) with check (app.has_perm('attendance.manage', region_id));
create policy attendance_self_insert on attendance for insert to app_user
  with check (app.employee_user(employee_id) = app.uid() and work_date = app.today_riyadh() and source = 'self');
create policy attendance_self_update on attendance for update to app_user
  using (app.employee_user(employee_id) = app.uid() and work_date = app.today_riyadh())
  with check (app.employee_user(employee_id) = app.uid() and work_date = app.today_riyadh() and source = 'self');

create policy files_select on files for select to app_user
  using (uploaded_by = app.uid() or app.has_perm(read_perm, region_id)
         or exists (select 1 from employees e where e.photo_file_id = files.id and e.user_id = app.uid())
         or exists (select 1 from employee_documents d where d.file_id = files.id
                      and app.employee_user(d.employee_id) = app.uid()));
create policy files_insert on files for insert to app_user
  with check (uploaded_by = app.uid() and app.can_access_region(region_id));
create policy files_delete on files for delete to app_user
  using (uploaded_by = app.uid() or app.has_perm('employee.manage', region_id));

grant execute on all functions in schema app to app_user;
