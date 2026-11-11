-- Phase 2: equipment. A central catalogue (12 categories, 86 types from the Equipment & Tools Master List) and a SEPARATE
-- asset register per region. No region is assumed to own any item. Rules enforced here:
--   * assets are region-scoped (RLS); the region of an asset changes ONLY through an approved + received transfer
--   * calibration / inspection due dates follow the latest certificate
--   * an asset can be allocated to a project only if it is available, in the project's region, in calibration for the
--     whole period, and not already allocated for an overlapping period (exclusion constraint)

create table equipment_categories (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code ~ '^EQ-[0-9]{2}$'),
  name          text not null unique,
  department_id uuid references departments(id),
  sort_order    integer not null default 0
);

create table equipment_types (
  id                   uuid primary key default gen_random_uuid(),
  category_id          uuid not null references equipment_categories(id),
  name                 text not null,
  requires_calibration boolean not null default false,
  requires_inspection  boolean not null default false,
  interval_days        integer not null default 365 check (interval_days > 0),
  tracking_mode        text not null default 'serialized' check (tracking_mode in ('serialized','quantity')),
  is_active            boolean not null default true,
  sort_order           integer not null default 0,
  unique (category_id, name)
);

create table assets (
  id                    uuid primary key default gen_random_uuid(),
  asset_tag             text not null unique,
  qr_token              text not null unique default encode(gen_random_bytes(12), 'hex'),
  type_id               uuid not null references equipment_types(id),
  region_id             uuid not null references regions(id),
  branch_id             uuid not null references branches(id),
  name                  text not null check (length(trim(name)) >= 2),
  manufacturer          text,
  model                 text,
  serial_no             text,
  purchase_date         date,
  supplier              text,
  purchase_cost         numeric(14,2) check (purchase_cost >= 0),
  custodian_employee_id uuid references employees(id) on delete set null,
  status                text not null default 'available'
                          check (status in ('available','under_calibration','under_maintenance','out_of_service','disposed')),
  condition             text not null default 'good' check (condition in ('new','good','fair','poor')),
  quantity              integer not null default 1 check (quantity >= 1),
  last_inspection_on    date,
  next_inspection_due   date,
  last_calibration_on   date,
  calibration_due       date,
  photo_file_id         uuid references files(id) on delete set null,
  notes                 text,
  is_sample             boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create unique index assets_serial_uq on assets (region_id, type_id, lower(serial_no)) where serial_no is not null and status <> 'disposed';
create index assets_region_status_idx on assets (region_id, status);
create index assets_region_cal_idx on assets (region_id, calibration_due);
create index assets_region_insp_idx on assets (region_id, next_inspection_due);
create index assets_name_trgm on assets using gin (name gin_trgm_ops);

create table asset_status_history (
  id          bigint generated always as identity primary key,
  asset_id    uuid not null references assets(id) on delete cascade,
  region_id   uuid not null,
  from_status text,
  to_status   text not null,
  at          timestamptz not null default now(),
  by_user     text
);
create index asset_status_history_asset_idx on asset_status_history (asset_id, id desc);

create table asset_certificates (
  id          uuid primary key default gen_random_uuid(),
  asset_id    uuid not null references assets(id) on delete cascade,
  region_id   uuid not null references regions(id),
  kind        text not null check (kind in ('calibration','inspection')),
  cert_number text,
  issued_on   date not null,
  expires_on  date not null,
  issuer      text,
  file_id     uuid references files(id) on delete set null,
  created_by  text,
  created_at  timestamptz not null default now(),
  check (expires_on >= issued_on)
);
create index asset_certs_asset_idx on asset_certificates (asset_id, kind);

create table asset_maintenance (
  id          uuid primary key default gen_random_uuid(),
  asset_id    uuid not null references assets(id) on delete cascade,
  region_id   uuid not null references regions(id),
  kind        text not null check (kind in ('preventive','repair','calibration','inspection')),
  status      text not null default 'open' check (status in ('open','done')),
  opened_on   date not null default current_date,
  closed_on   date,
  cost        numeric(14,2) check (cost >= 0),
  vendor      text,
  description text not null check (length(trim(description)) >= 3),
  created_by  text,
  created_at  timestamptz not null default now(),
  check (closed_on is null or closed_on >= opened_on),
  check ((status = 'done') = (closed_on is not null))
);
create index asset_maintenance_asset_idx on asset_maintenance (asset_id, opened_on desc);

create table asset_reservations (
  id          uuid primary key default gen_random_uuid(),
  asset_id    uuid not null references assets(id) on delete cascade,
  project_id  uuid not null references projects(id) on delete cascade,
  region_id   uuid not null references regions(id),
  period      daterange not null check (not isempty(period)),
  note        text,
  released_at timestamptz,
  created_by  text,
  created_at  timestamptz not null default now(),
  constraint asset_reservations_no_overlap exclude using gist (asset_id with =, period with &&) where (released_at is null)
);
create index asset_reservations_project_idx on asset_reservations (project_id);

create table asset_transfers (
  id                 uuid primary key default gen_random_uuid(),
  asset_id           uuid not null references assets(id) on delete cascade,
  from_region_id     uuid not null references regions(id),
  to_region_id       uuid not null references regions(id),
  region_id          uuid not null references regions(id),          -- origin, for audit symmetry
  from_branch_id     uuid references branches(id),
  status             text not null default 'requested' check (status in ('requested','approved','received','rejected','cancelled')),
  reason             text,
  requested_by       text,
  requested_at       timestamptz not null default now(),
  decided_by         text,
  decided_at         timestamptz,
  decision_note      text,
  received_by        text,
  received_at        timestamptz,
  received_branch_id uuid references branches(id),
  check (from_region_id <> to_region_id)
);
create unique index asset_transfers_one_open on asset_transfers (asset_id) where status in ('requested','approved');

-- ================================================================ triggers
create function app.assets_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; cat text; short text;
begin
  select et.*, c.code as cat_code into t from equipment_types et join equipment_categories c on c.id = et.category_id where et.id = new.type_id;
  if t.id is null then raise exception 'unknown equipment type'; end if;
  if not exists (select 1 from branches b where b.id = new.branch_id and b.region_id = new.region_id) then raise exception 'branch does not belong to the selected region'; end if;
  if new.custodian_employee_id is not null
     and not exists (select 1 from employees e where e.id = new.custodian_employee_id and e.region_id = new.region_id) then
    raise exception 'the custodian must be an employee of the same region';
  end if;
  if t.tracking_mode = 'serialized' and new.quantity <> 1 then raise exception 'a serialised item has quantity 1; register each unit separately'; end if;

  if tg_op = 'INSERT' then
    select short_code into short from regions where id = new.region_id;
    if new.asset_tag is null or new.asset_tag = '' then
      new.asset_tag := replace(t.cat_code, '-', '') || '-' || short || '-' || lpad(app.next_counter('asset:' || short)::text, 6, '0');
    end if;
    return new;
  end if;

  if new.asset_tag <> old.asset_tag or new.qr_token <> old.qr_token or new.type_id <> old.type_id then
    raise exception 'asset tag, QR code and type are immutable';
  end if;
  if new.region_id <> old.region_id and coalesce(current_setting('app.internal', true), '') <> '1' then
    raise exception 'an asset changes region only through an approved transfer';
  end if;
  if old.status = 'disposed' and new.status <> 'disposed' then raise exception 'a disposed asset cannot be brought back'; end if;
  return new;
end $$;
create trigger assets_before_write before insert or update on assets for each row execute function app.assets_before_write();
create trigger assets_touch before update on assets for each row execute function app.touch_updated_at();

create function app.assets_status_history() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    insert into asset_status_history (asset_id, region_id, from_status, to_status, by_user) values (new.id, new.region_id, null, new.status, app.uid());
  elsif new.status <> old.status then
    insert into asset_status_history (asset_id, region_id, from_status, to_status, by_user) values (new.id, new.region_id, old.status, new.status, app.uid());
  end if;
  return null;
end $$;
create trigger assets_status_history after insert or update on assets for each row execute function app.assets_status_history();

-- certificates drive the due dates
create function app.recalc_asset_dates(p_asset uuid) returns void
  language sql security definer set search_path = public, pg_temp as $$
  update assets a set
    last_calibration_on = (select max(issued_on) from asset_certificates where asset_id = a.id and kind = 'calibration'),
    calibration_due     = (select max(expires_on) from asset_certificates where asset_id = a.id and kind = 'calibration'),
    last_inspection_on  = (select max(issued_on) from asset_certificates where asset_id = a.id and kind = 'inspection'),
    next_inspection_due = (select max(expires_on) from asset_certificates where asset_id = a.id and kind = 'inspection')
  where a.id = p_asset $$;

create function app.certs_before_insert() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  select region_id into new.region_id from assets where id = new.asset_id;
  if new.region_id is null then raise exception 'unknown asset'; end if;
  new.created_by := app.uid();
  return new;
end $$;
create trigger certs_before_insert before insert on asset_certificates for each row execute function app.certs_before_insert();

create function app.certs_after_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform app.recalc_asset_dates(coalesce(new.asset_id, old.asset_id));
  return null;
end $$;
create trigger certs_after_write after insert or update or delete on asset_certificates for each row execute function app.certs_after_write();

-- maintenance moves the asset in and out of its service state
create function app.maint_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare st text;
begin
  if tg_op = 'INSERT' then
    select region_id, status into new.region_id, st from assets where id = new.asset_id;
    if new.region_id is null then raise exception 'unknown asset'; end if;
    if st = 'disposed' then raise exception 'a disposed asset cannot be serviced'; end if;
    new.created_by := app.uid(); new.status := 'open'; new.closed_on := null;
  elsif new.status = 'done' and old.status = 'open' and new.closed_on is null then
    new.closed_on := app.today_riyadh();
  elsif old.status = 'done' and new.status = 'open' then
    raise exception 'a closed maintenance record cannot be reopened';
  end if;
  return new;
end $$;
create trigger maint_before_write before insert or update on asset_maintenance for each row execute function app.maint_before_write();

create function app.maint_after_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' and new.status = 'open' then
    update assets set status = case when new.kind = 'calibration' then 'under_calibration' else 'under_maintenance' end
      where id = new.asset_id and status = 'available';
  elsif tg_op = 'UPDATE' and old.status = 'open' and new.status = 'done' then
    if not exists (select 1 from asset_maintenance where asset_id = new.asset_id and status = 'open') then
      update assets set status = 'available' where id = new.asset_id and status in ('under_calibration','under_maintenance');
    end if;
  end if;
  return null;
end $$;
create trigger maint_after_write after insert or update on asset_maintenance for each row execute function app.maint_after_write();

-- allocation rules
create function app.reservations_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; pr record; t record;
begin
  if tg_op = 'UPDATE' then
    if new.asset_id <> old.asset_id or new.project_id <> old.project_id or new.period <> old.period then raise exception 'an allocation cannot be changed; release it and allocate again'; end if;
    return new;
  end if;
  select * into a from assets where id = new.asset_id;
  select * into pr from projects where id = new.project_id;
  select * into t from equipment_types where id = a.type_id;
  if a.id is null or pr.id is null then raise exception 'unknown asset or project'; end if;
  if a.region_id <> pr.region_id then raise exception 'the equipment belongs to another region'; end if;
  if pr.status not in ('planning','in_progress') then raise exception 'equipment can only be allocated to a planned or running project'; end if;
  if a.status <> 'available' then raise exception 'this equipment is not available (%)', replace(a.status, '_', ' '); end if;
  if exists (select 1 from asset_transfers x where x.asset_id = a.id and x.status in ('requested','approved')) then raise exception 'this equipment has a transfer in progress'; end if;
  if t.requires_calibration and (a.calibration_due is null or a.calibration_due < upper(new.period) - 1) then
    raise exception 'calibration is missing or expires before the end of the allocation';
  end if;
  if t.requires_inspection and (a.next_inspection_due is null or a.next_inspection_due < upper(new.period) - 1) then
    raise exception 'inspection is missing or expires before the end of the allocation';
  end if;
  new.region_id := a.region_id; new.created_by := app.uid(); new.released_at := null;
  return new;
end $$;
create trigger reservations_before_write before insert or update on asset_reservations for each row execute function app.reservations_before_write();

-- transfers
create function app.transfers_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare a record;
begin
  if tg_op = 'INSERT' then
    select * into a from assets where id = new.asset_id;
    if a.id is null then raise exception 'unknown asset'; end if;
    if a.status = 'disposed' then raise exception 'a disposed asset cannot be transferred'; end if;
    new.from_region_id := a.region_id; new.region_id := a.region_id; new.from_branch_id := a.branch_id;
    if new.to_region_id = a.region_id then raise exception 'choose a different region'; end if;
    if exists (select 1 from asset_reservations r where r.asset_id = a.id and r.released_at is null and upper(r.period) > app.today_riyadh()) then
      raise exception 'release the equipment from its projects before transferring it';
    end if;
    new.status := 'requested'; new.requested_by := app.uid(); new.requested_at := now();
    return new;
  end if;

  if new.asset_id <> old.asset_id or new.from_region_id <> old.from_region_id or new.to_region_id <> old.to_region_id then raise exception 'transfer identity is immutable'; end if;
  if new.status = old.status then return new; end if;
  if (old.status, new.status) not in (('requested','approved'), ('requested','rejected'), ('requested','cancelled'), ('approved','received'), ('approved','cancelled')) then
    raise exception 'a transfer cannot move from % to %', old.status, new.status;
  end if;
  if new.status in ('approved','rejected') then
    if not app.has_perm('equipment.transfer.approve', null) then raise exception 'only Head Office may approve or reject a transfer'; end if;
    if new.status = 'rejected' and coalesce(trim(new.decision_note), '') = '' then raise exception 'a reason is required to reject a transfer'; end if;
    new.decided_by := app.uid(); new.decided_at := now();
  elsif new.status = 'cancelled' then
    if not (app.has_perm('equipment.transfer.request', new.from_region_id) or app.has_perm('equipment.transfer.approve', null)) then
      raise exception 'only the requesting region or Head Office may cancel a transfer';
    end if;
  elsif new.status = 'received' then
    if not app.has_perm('equipment.manage', new.to_region_id) then raise exception 'only the receiving region may confirm receipt'; end if;
    if new.received_branch_id is null or not exists (select 1 from branches b where b.id = new.received_branch_id and b.region_id = new.to_region_id) then
      raise exception 'choose the receiving city in the destination region';
    end if;
    new.received_by := app.uid(); new.received_at := now();
  end if;
  return new;
end $$;
create trigger transfers_before_write before insert or update on asset_transfers for each row execute function app.transfers_before_write();

create function app.transfers_after_update() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'received' and old.status <> 'received' then
    perform set_config('app.internal', '1', true);
    begin
      update assets set region_id = new.to_region_id, branch_id = new.received_branch_id, custodian_employee_id = null where id = new.asset_id;
    exception when others then
      perform set_config('app.internal', '0', true);
      raise;
    end;
    perform set_config('app.internal', '0', true);
  end if;
  return null;
end $$;
create trigger transfers_after_update after update on asset_transfers for each row execute function app.transfers_after_update();

-- ================================================================ audit
select app.attach_audit('assets');
select app.attach_audit('asset_certificates');
select app.attach_audit('asset_maintenance');
select app.attach_audit('asset_reservations');
select app.attach_audit('asset_transfers');
select app.attach_audit('equipment_types');

-- ================================================================ RLS
alter table equipment_categories enable row level security;
alter table equipment_types      enable row level security;
alter table assets               enable row level security;
alter table asset_status_history enable row level security;
alter table asset_certificates   enable row level security;
alter table asset_maintenance    enable row level security;
alter table asset_reservations   enable row level security;
alter table asset_transfers      enable row level security;

create policy equipment_categories_select on equipment_categories for select to app_user using (app.uid() is not null);
create policy equipment_categories_write on equipment_categories for all to app_user
  using (app.has_perm('region.manage', null)) with check (app.has_perm('region.manage', null));
create policy equipment_types_select on equipment_types for select to app_user using (app.uid() is not null);
create policy equipment_types_write on equipment_types for all to app_user
  using (app.has_perm('region.manage', null)) with check (app.has_perm('region.manage', null));

create policy assets_select on assets for select to app_user using (app.has_perm('equipment.read', region_id));
create policy assets_insert on assets for insert to app_user with check (app.has_perm('equipment.manage', region_id));
create policy assets_update on assets for update to app_user
  using (app.has_perm('equipment.manage', region_id)) with check (app.has_perm('equipment.manage', region_id) or coalesce(current_setting('app.internal', true), '') = '1');

create policy asset_status_history_select on asset_status_history for select to app_user using (app.has_perm('equipment.read', region_id));

create policy asset_certs_select on asset_certificates for select to app_user using (app.has_perm('equipment.read', region_id));
create policy asset_certs_write on asset_certificates for all to app_user
  using (app.has_perm('equipment.maintenance', region_id) or app.has_perm('equipment.manage', region_id))
  with check (app.has_perm('equipment.maintenance', region_id) or app.has_perm('equipment.manage', region_id));

create policy asset_maint_select on asset_maintenance for select to app_user using (app.has_perm('equipment.read', region_id));
create policy asset_maint_write on asset_maintenance for all to app_user
  using (app.has_perm('equipment.maintenance', region_id) or app.has_perm('equipment.manage', region_id))
  with check (app.has_perm('equipment.maintenance', region_id) or app.has_perm('equipment.manage', region_id));

create policy asset_res_select on asset_reservations for select to app_user using (app.has_perm('equipment.read', region_id));
create policy asset_res_write on asset_reservations for all to app_user
  using (app.has_perm('crew.manage', region_id)) with check (app.has_perm('crew.manage', region_id));

create policy asset_transfers_select on asset_transfers for select to app_user
  using (app.has_perm('equipment.read', from_region_id) or app.has_perm('equipment.read', to_region_id));
create policy asset_transfers_insert on asset_transfers for insert to app_user
  with check (app.has_perm('equipment.transfer.request', region_id));
create policy asset_transfers_update on asset_transfers for update to app_user
  using (app.has_perm('equipment.transfer.approve', null) or app.has_perm('equipment.transfer.request', from_region_id) or app.has_perm('equipment.manage', to_region_id))
  with check (true);

-- files: certificate scans and asset photos follow their rows, so they stay readable after a transfer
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
         or exists (select 1 from employee_documents d where d.file_id = files.id and app.employee_user(d.employee_id) = app.uid()));

grant execute on all functions in schema app to app_user;
