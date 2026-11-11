-- Client portal foundation: service catalogue, clients and their sign-ins, RFQs with status history and attachments.
-- Client users are NOT given a role in user_roles (that would grant region scope). They are identified by
-- client_contacts.user_id and every client-facing policy compares against app.current_client_id().

-- ---------------------------------------------------------------- service catalogue (563 coded services; code = project code)
create table service_families (
  prefix         text primary key check (prefix ~ '^[A-Z]{3}$'),
  name           text not null,
  delivery_unit  text not null check (delivery_unit in ('region','head_office')),
  sort_order     integer not null default 0
);

create table services (
  code           text primary key check (code ~ '^[A-Z]{3}-[0-9]{3}$'),
  family         text not null references service_families(prefix),
  category       text not null,
  name           text not null,
  delivery_unit  text not null check (delivery_unit in ('region','head_office')),
  code_origin    text not null check (code_origin in ('from_pdf','proposed')),
  is_active      boolean not null default true,
  sort_order     integer not null default 0
);
create index services_family_idx on services (family, sort_order);
create index services_name_trgm on services using gin (name gin_trgm_ops);

-- ---------------------------------------------------------------- clients
create table clients (
  id          uuid primary key default gen_random_uuid(),
  client_no   text not null unique,
  name        text not null check (length(trim(name)) >= 2),
  cr_number   text,
  vat_number  text,
  address     text,
  city        text,
  region_id   uuid references regions(id),            -- NULL until an RFQ is assigned to a region
  status      text not null default 'active' check (status in ('active','inactive')),
  is_sample   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table client_contacts (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references clients(id) on delete cascade,
  user_id     text unique references profiles(user_id) on delete set null,
  full_name   text not null,
  email       text not null,
  mobile      text,
  job_title   text,
  is_primary  boolean not null default false,
  created_at  timestamptz not null default now()
);
create index client_contacts_client_idx on client_contacts (client_id);

create function app.current_client_id() returns uuid
  language sql stable security definer set search_path = public, pg_temp as $$
  select cc.client_id from client_contacts cc join profiles p on p.user_id = cc.user_id and p.is_active
   where cc.user_id = app.uid() limit 1 $$;

create function app.client_region(p_client uuid) returns uuid
  language sql stable security definer set search_path = public, pg_temp as $$
  select region_id from clients where id = p_client $$;

create function app.clients_before_insert() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.client_no is null or new.client_no = '' then
    new.client_no := 'CL-' || lpad(app.next_counter('client')::text, 4, '0');
  end if;
  return new;
end $$;
create trigger clients_before_insert before insert on clients for each row execute function app.clients_before_insert();
create trigger clients_touch before update on clients for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------- files: allow client-owned files (no region yet)
alter table files alter column region_id drop not null;
alter table files add column client_id uuid references clients(id) on delete cascade;
alter table files add constraint files_owner_check check (region_id is not null or client_id is not null);

-- ---------------------------------------------------------------- RFQs
create table rfqs (
  id                   uuid primary key default gen_random_uuid(),
  rfq_no               text not null unique,
  client_id            uuid not null references clients(id) on delete cascade,
  submitted_by         text references profiles(user_id) on delete set null,
  title                text not null check (length(trim(title)) >= 3),
  description          text,
  site_location        text,
  required_by          date,
  status               text not null default 'submitted'
                         check (status in ('submitted','under_review','assigned','in_estimation','quoted','accepted','declined','cancelled')),
  status_note          text,
  assigned_region_id   uuid references regions(id),
  assigned_manager_id  uuid references employees(id) on delete set null,
  submitted_at         timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index rfqs_client_idx on rfqs (client_id, submitted_at desc);
create index rfqs_status_idx on rfqs (status, submitted_at desc);
create index rfqs_region_idx on rfqs (assigned_region_id, status);

create table rfq_services (
  rfq_id        uuid not null references rfqs(id) on delete cascade,
  service_code  text not null references services(code),
  primary key (rfq_id, service_code)
);

create table rfq_attachments (
  id          uuid primary key default gen_random_uuid(),
  rfq_id      uuid not null references rfqs(id) on delete cascade,
  file_id     uuid not null unique references files(id) on delete restrict,
  created_at  timestamptz not null default now()
);

create table rfq_events (
  id             bigint generated always as identity primary key,
  rfq_id         uuid not null references rfqs(id) on delete cascade,
  at             timestamptz not null default now(),
  actor_user_id  text,
  from_status    text,
  to_status      text not null,
  note           text
);
create index rfq_events_rfq_idx on rfq_events (rfq_id, id);

-- Allowed status moves. Anything else is rejected by the database, whoever asks.
create function app.rfq_transition_ok(p_from text, p_to text) returns boolean
  language sql immutable as $$
  select (p_from, p_to) in (
    ('submitted','under_review'), ('submitted','cancelled'), ('submitted','declined'),
    ('under_review','assigned'), ('under_review','declined'), ('under_review','cancelled'),
    ('assigned','in_estimation'), ('assigned','declined'),
    ('in_estimation','quoted'), ('in_estimation','declined'),
    ('quoted','accepted'), ('quoted','declined'), ('quoted','in_estimation')) $$;

create function app.rfqs_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare yy text := to_char(now() at time zone 'Asia/Riyadh', 'YY');
begin
  if tg_op = 'INSERT' then
    if new.rfq_no is null or new.rfq_no = '' then
      new.rfq_no := 'RFQ-' || yy || '-' || lpad(app.next_counter('rfq:' || yy)::text, 4, '0');
    end if;
    return new;
  end if;

  if new.rfq_no <> old.rfq_no or new.client_id <> old.client_id then raise exception 'rfq_no and client are immutable'; end if;

  -- A client may only cancel their own RFQ while it is still unassigned; nothing else about it can change.
  if app.uid() is not null and app.current_client_id() is not null and not app.has_perm('rfq.triage', null) then
    if new.status <> 'cancelled' or old.status not in ('submitted','under_review')
       or (to_jsonb(new) - 'status' - 'status_note' - 'updated_at') <> (to_jsonb(old) - 'status' - 'status_note' - 'updated_at') then
      raise exception 'clients may only cancel an RFQ that has not been assigned';
    end if;
  end if;

  if new.status <> old.status then
    if not app.rfq_transition_ok(old.status, new.status) then
      raise exception 'an RFQ cannot move from % to %', old.status, new.status;
    end if;
    if new.status = 'assigned' and (new.assigned_region_id is null or new.assigned_manager_id is null) then
      raise exception 'assign a region and a manager first';
    end if;
    if new.status = 'declined' and coalesce(trim(new.status_note), '') = '' then
      raise exception 'a reason is required to decline an RFQ';
    end if;
    insert into rfq_events (rfq_id, actor_user_id, from_status, to_status, note)
      values (new.id, app.uid(), old.status, new.status, new.status_note);
  end if;
  return new;
end $$;
create trigger rfqs_before_write before insert or update on rfqs for each row execute function app.rfqs_before_write();
create trigger rfqs_touch before update on rfqs for each row execute function app.touch_updated_at();

create function app.rfqs_after_insert() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into rfq_events (rfq_id, actor_user_id, from_status, to_status) values (new.id, new.submitted_by, null, 'submitted');
  return new;
end $$;
create trigger rfqs_after_insert after insert on rfqs for each row execute function app.rfqs_after_insert();

-- ---------------------------------------------------------------- audit
select app.attach_audit('clients');
select app.attach_audit('client_contacts');
select app.attach_audit('rfqs');
select app.attach_audit('rfq_attachments');

-- ---------------------------------------------------------------- RLS
alter table service_families  enable row level security;
alter table services          enable row level security;
alter table clients           enable row level security;
alter table client_contacts   enable row level security;
alter table rfqs              enable row level security;
alter table rfq_services      enable row level security;
alter table rfq_attachments   enable row level security;
alter table rfq_events        enable row level security;

create policy service_families_select on service_families for select to app_user using (app.uid() is not null);
create policy service_families_write on service_families for all to app_user
  using (app.has_perm('region.manage', null)) with check (app.has_perm('region.manage', null));
create policy services_select on services for select to app_user using (app.uid() is not null);
create policy services_write on services for all to app_user
  using (app.has_perm('region.manage', null)) with check (app.has_perm('region.manage', null));

create policy clients_select on clients for select to app_user
  using (id = app.current_client_id() or app.has_perm('client.read', region_id));
create policy clients_write on clients for all to app_user
  using (app.has_perm('client.manage', region_id)) with check (app.has_perm('client.manage', region_id));

create policy client_contacts_select on client_contacts for select to app_user
  using (client_id = app.current_client_id() or app.has_perm('client.read', app.client_region(client_id)));
create policy client_contacts_write on client_contacts for all to app_user
  using (app.has_perm('client.manage', app.client_region(client_id)))
  with check (app.has_perm('client.manage', app.client_region(client_id)));

-- RFQs: the client sees its own; Head Office triage sees all; a region sees only RFQs assigned to it
create policy rfqs_select on rfqs for select to app_user
  using (client_id = app.current_client_id()
         or app.has_perm('rfq.triage', null)
         or (assigned_region_id is not null and app.has_perm('rfq.read', assigned_region_id)));
create policy rfqs_client_insert on rfqs for insert to app_user
  with check (client_id = app.current_client_id() and submitted_by = app.uid() and status = 'submitted');
create policy rfqs_client_cancel on rfqs for update to app_user
  using (client_id = app.current_client_id() and status in ('submitted','under_review'))
  with check (client_id = app.current_client_id());
create policy rfqs_triage_update on rfqs for update to app_user
  using (app.has_perm('rfq.triage', null)) with check (app.has_perm('rfq.triage', null));

create policy rfq_services_select on rfq_services for select to app_user
  using (exists (select 1 from rfqs r where r.id = rfq_id));
create policy rfq_services_insert on rfq_services for insert to app_user
  with check (exists (select 1 from rfqs r where r.id = rfq_id and r.client_id = app.current_client_id() and r.submitted_by = app.uid()));

create policy rfq_attachments_select on rfq_attachments for select to app_user
  using (exists (select 1 from rfqs r where r.id = rfq_id));
create policy rfq_attachments_insert on rfq_attachments for insert to app_user
  with check (exists (select 1 from rfqs r where r.id = rfq_id and r.client_id = app.current_client_id() and r.submitted_by = app.uid()));

create policy rfq_events_select on rfq_events for select to app_user
  using (exists (select 1 from rfqs r where r.id = rfq_id));

-- files: replace the policies so client-owned and RFQ files follow the RFQ's visibility
drop policy files_select on files;
drop policy files_insert on files;
create policy files_select on files for select to app_user
  using (uploaded_by = app.uid()
         or (region_id is not null and app.has_perm(read_perm, region_id))
         or (client_id is not null and client_id = app.current_client_id())
         or exists (select 1 from rfq_attachments a where a.file_id = files.id)
         or exists (select 1 from employees e where e.photo_file_id = files.id and e.user_id = app.uid())
         or exists (select 1 from employee_documents d where d.file_id = files.id and app.employee_user(d.employee_id) = app.uid()));
create policy files_insert on files for insert to app_user
  with check (uploaded_by = app.uid()
              and ((region_id is not null and app.can_access_region(region_id))
                   or (client_id is not null and client_id = app.current_client_id())));

grant execute on all functions in schema app to app_user;
