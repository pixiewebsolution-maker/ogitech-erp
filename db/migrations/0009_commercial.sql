-- Commercial chain behind the client portal:
--   RFQ -> quotation (prepared by the region, issued by Head Office, accepted by the client) -> project (service code = project code)
--   -> released reports & certificates -> invoice (Head Office Accounts only) -> payments / client payment notices.
-- All rules (status moves, locking, numbering, totals, overpayment) are enforced here, not only in the UI.

-- ---------------------------------------------------------------- service requests reuse the RFQ pipeline
alter table rfqs add column kind text not null default 'rfq' check (kind in ('rfq','service_request'));
-- related_project_id is added after projects exist (below)

-- ---------------------------------------------------------------- quotations
create table quotations (
  id            uuid primary key default gen_random_uuid(),
  quote_no      text not null unique,
  rfq_id        uuid not null references rfqs(id) on delete cascade,
  client_id     uuid not null references clients(id),
  region_id     uuid not null references regions(id),
  version       integer not null,
  status        text not null default 'draft'
                  check (status in ('draft','pending_approval','sent','accepted','rejected','expired','superseded')),
  valid_until   date,
  terms         text,
  vat_rate      numeric(5,4) not null default 0.15 check (vat_rate >= 0 and vat_rate < 1),
  subtotal      numeric(14,2) not null default 0,
  vat_amount    numeric(14,2) not null default 0,
  total         numeric(14,2) not null default 0,
  prepared_by   text references profiles(user_id) on delete set null,
  approved_by   text references profiles(user_id) on delete set null,
  sent_at       timestamptz,
  decided_at    timestamptz,
  decided_by    text,
  decision_note text,
  is_sample     boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (rfq_id, version)
);
create index quotations_client_idx on quotations (client_id, status);
create index quotations_region_idx on quotations (region_id, status);

create table quotation_items (
  id            uuid primary key default gen_random_uuid(),
  quotation_id  uuid not null references quotations(id) on delete cascade,
  line_no       integer not null,
  service_code  text references services(code),
  description   text not null check (length(trim(description)) >= 3),
  qty           numeric(12,2) not null check (qty > 0),
  unit          text not null default 'job',
  unit_price    numeric(14,2) not null check (unit_price >= 0),
  line_total    numeric(14,2) generated always as (round(qty * unit_price, 2)) stored,
  unique (quotation_id, line_no)
);

-- ---------------------------------------------------------------- projects
create table projects (
  id                    uuid primary key default gen_random_uuid(),
  project_code          text not null unique,          -- {SERVICE}-{R#}-{YY}-{NNNN}, e.g. NDT-003-R1-26-0001
  rfq_id                uuid references rfqs(id) on delete set null,
  quotation_id          uuid unique references quotations(id) on delete set null,
  client_id             uuid not null references clients(id),
  region_id             uuid not null references regions(id),
  title                 text not null,
  site_location         text,
  primary_service_code  text not null references services(code),
  status                text not null default 'planning'
                          check (status in ('planning','in_progress','work_completed','completed','on_hold','cancelled')),
  start_date            date,
  end_date              date,
  completed_on          date,
  invoice_requested_at  timestamptz,
  invoice_requested_by  text,
  is_sample             boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index projects_client_idx on projects (client_id, status);
create index projects_region_idx on projects (region_id, status);

alter table rfqs add column related_project_id uuid references projects(id) on delete set null;

create table project_services (
  project_id    uuid not null references projects(id) on delete cascade,
  line_no       integer not null,
  service_code  text not null references services(code),
  description   text not null,
  primary key (project_id, line_no)
);

create table project_documents (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references projects(id) on delete cascade,
  region_id    uuid not null references regions(id),
  kind         text not null check (kind in ('report','certificate','other')),
  title        text not null check (length(trim(title)) >= 3),
  file_id      uuid not null unique references files(id) on delete restrict,
  issued_on    date,
  released     boolean not null default false,
  released_at  timestamptz,
  released_by  text,
  uploaded_by  text,
  created_at   timestamptz not null default now()
);
create index project_documents_project_idx on project_documents (project_id);

-- ---------------------------------------------------------------- invoices and payments (Head Office Accounts)
create table invoices (
  id           uuid primary key default gen_random_uuid(),
  invoice_no   text not null unique,
  project_id   uuid not null references projects(id),
  client_id    uuid not null references clients(id),
  region_id    uuid not null references regions(id),
  status       text not null default 'draft' check (status in ('draft','issued','partially_paid','paid','void')),
  issue_date   date,
  due_date     date,
  vat_rate     numeric(5,4) not null default 0.15,
  subtotal     numeric(14,2) not null default 0,
  vat_amount   numeric(14,2) not null default 0,
  total        numeric(14,2) not null default 0,
  paid_amount  numeric(14,2) not null default 0,
  notes        text,
  is_sample    boolean not null default false,
  created_by   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (paid_amount <= total)
);
create index invoices_client_idx on invoices (client_id, status);
create index invoices_region_idx on invoices (region_id, status);
create index invoices_project_idx on invoices (project_id);

create table invoice_items (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references invoices(id) on delete cascade,
  line_no     integer not null,
  description text not null check (length(trim(description)) >= 3),
  qty         numeric(12,2) not null check (qty > 0),
  unit        text not null default 'job',
  unit_price  numeric(14,2) not null check (unit_price >= 0),
  line_total  numeric(14,2) generated always as (round(qty * unit_price, 2)) stored,
  unique (invoice_id, line_no)
);

create table payments (
  id           uuid primary key default gen_random_uuid(),
  receipt_no   text not null unique,
  invoice_id   uuid not null references invoices(id),
  amount       numeric(14,2) not null check (amount > 0),
  method       text not null check (method in ('bank_transfer','cheque','cash','other')),
  reference    text,
  received_on  date not null,
  recorded_by  text,
  created_at   timestamptz not null default now()
);
create index payments_invoice_idx on payments (invoice_id);

create table payment_notices (
  id             uuid primary key default gen_random_uuid(),
  invoice_id     uuid not null references invoices(id),
  client_id      uuid not null references clients(id),
  amount         numeric(14,2) not null check (amount > 0),
  reference      text not null check (length(trim(reference)) >= 2),
  paid_on        date not null,
  proof_file_id  uuid references files(id) on delete set null,
  status         text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  review_note    text,
  created_by     text,
  reviewed_by    text,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now()
);
create index payment_notices_status_idx on payment_notices (status, created_at);

-- ================================================================ functions and triggers
create function app.yy() returns text language sql stable as $$ select to_char(now() at time zone 'Asia/Riyadh', 'YY') $$;

create function app.make_project_code(p_service text, p_region uuid) returns text
  language plpgsql security definer set search_path = public, pg_temp as $$
declare short text; y text := app.yy();
begin
  select short_code into short from regions where id = p_region;
  return p_service || '-' || short || '-' || y || '-' || lpad(app.next_counter('proj:' || p_service || ':' || short || ':' || y)::text, 4, '0');
end $$;

create function app.default_vat() returns numeric
  language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select (value #>> '{}')::numeric from settings where key = 'finance.vat_rate' and region_id is null), 0.15) $$;

-- ---- quotation totals follow the items (draft only)
create function app.recalc_quotation(p_id uuid) returns void
  language sql security definer set search_path = public, pg_temp as $$
  update quotations q set
    subtotal = coalesce(s.sub, 0),
    vat_amount = round(coalesce(s.sub, 0) * q.vat_rate, 2),
    total = coalesce(s.sub, 0) + round(coalesce(s.sub, 0) * q.vat_rate, 2)
  from (select sum(line_total) as sub from quotation_items where quotation_id = p_id) s
  where q.id = p_id $$;

create function app.quotation_items_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare qid uuid := coalesce(new.quotation_id, old.quotation_id); st text;
begin
  select status into st from quotations where id = qid;
  if st is distinct from 'draft' then raise exception 'the quotation is locked; return it to draft to edit lines'; end if;
  perform app.recalc_quotation(qid);
  return null;
end $$;
create trigger quotation_items_guard after insert or update or delete on quotation_items
  for each row execute function app.quotation_items_guard();

create function app.quotations_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; n integer; lines integer; yy text := app.yy();
begin
  if tg_op = 'INSERT' then
    select * into r from rfqs where id = new.rfq_id;
    if r.id is null then raise exception 'unknown RFQ'; end if;
    if r.assigned_region_id is null or r.status not in ('assigned','in_estimation','quoted') then
      raise exception 'only an assigned RFQ can be quoted';
    end if;
    new.client_id := r.client_id;
    new.region_id := r.assigned_region_id;
    new.version := coalesce((select max(version) from quotations where rfq_id = new.rfq_id), 0) + 1;
    if new.quote_no is null or new.quote_no = '' then
      new.quote_no := 'QTN-' || yy || '-' || lpad(app.next_counter('qtn:' || yy)::text, 4, '0');
    end if;
    new.vat_rate := app.default_vat();
    new.status := 'draft';
    new.prepared_by := app.uid();
    return new;
  end if;

  if new.rfq_id <> old.rfq_id or new.client_id <> old.client_id or new.region_id <> old.region_id
     or new.quote_no <> old.quote_no or new.version <> old.version then
    raise exception 'quotation identity is immutable';
  end if;

  if app.current_client_id() is not null and not app.has_perm('quotation.issue', null)
     and (new.valid_until, new.terms, new.subtotal, new.vat_amount, new.total, new.vat_rate)
         is distinct from (old.valid_until, old.terms, old.subtotal, old.vat_amount, old.total, old.vat_rate) then
    raise exception 'clients cannot change the terms of a quotation';
  end if;

  if new.status = old.status then
    if old.status <> 'draft'
       and (new.valid_until, new.terms, new.subtotal, new.vat_amount, new.total, new.vat_rate)
           is distinct from (old.valid_until, old.terms, old.subtotal, old.vat_amount, old.total, old.vat_rate) then
      raise exception 'the quotation is locked';
    end if;
    return new;
  end if;

  -- status moves
  if (old.status, new.status) not in (
      ('draft','pending_approval'), ('pending_approval','draft'), ('pending_approval','sent'),
      ('sent','accepted'), ('sent','rejected'), ('sent','superseded'), ('sent','expired')) then
    raise exception 'a quotation cannot move from % to %', old.status, new.status;
  end if;

  if new.status = 'pending_approval' then
    select count(*) into n from quotation_items where quotation_id = new.id;
    select count(*) into lines from quotation_items where quotation_id = new.id and service_code is not null;
    if n = 0 then raise exception 'add at least one line before sending for approval'; end if;
    if lines = 0 then raise exception 'at least one line must reference a service code (it names the project)'; end if;
    if new.valid_until is null or new.valid_until < app.today_riyadh() then raise exception 'set a validity date in the future'; end if;
  elsif new.status = 'sent' then
    if not app.has_perm('quotation.issue', null) then raise exception 'only Head Office may issue a quotation to the client'; end if;
    new.approved_by := app.uid(); new.sent_at := now();
  elsif new.status in ('accepted','rejected') then
    if not (new.client_id = app.current_client_id() or app.has_perm('quotation.issue', null)) then
      raise exception 'only the client may decide on this quotation';
    end if;
    if new.status = 'accepted' and old.valid_until < app.today_riyadh() then raise exception 'this quotation has expired'; end if;
    new.decided_at := now(); new.decided_by := app.uid();
  elsif new.status in ('superseded','expired') then
    if not app.has_perm('quotation.issue', null) then raise exception 'only Head Office may do this'; end if;
  end if;
  return new;
end $$;
create trigger quotations_before_write before insert or update on quotations for each row execute function app.quotations_before_write();
create trigger quotations_touch before update on quotations for each row execute function app.touch_updated_at();

create function app.quotations_after_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare p uuid; r record; svc text; pcode text;
begin
  perform set_config('app.internal', '1', true);   -- lets this trusted function move the RFQ on the client's behalf
  if tg_op = 'INSERT' then
    update rfqs set status = 'in_estimation' where id = new.rfq_id and status = 'assigned';
    update rfqs set status = 'in_estimation' where id = new.rfq_id and status = 'quoted';
    perform set_config('app.internal', '0', true);
    return null;
  end if;
  if new.status = old.status then perform set_config('app.internal', '0', true); return null; end if;

  if new.status = 'sent' then
    update rfqs set status = 'quoted' where id = new.rfq_id and status = 'in_estimation';
  elsif new.status = 'rejected' then
    update rfqs set status = 'declined', status_note = coalesce(nullif(new.decision_note, ''), 'Quotation rejected by the client') where id = new.rfq_id and status = 'quoted';
  elsif new.status = 'accepted' then
    update rfqs set status = 'accepted' where id = new.rfq_id and status = 'quoted';
    update quotations set status = 'superseded' where rfq_id = new.rfq_id and id <> new.id and status = 'sent';
    select * into r from rfqs where id = new.rfq_id;
    select service_code into svc from quotation_items where quotation_id = new.id and service_code is not null order by line_no limit 1;
    pcode := app.make_project_code(svc, new.region_id);
    insert into projects (project_code, rfq_id, quotation_id, client_id, region_id, title, site_location, primary_service_code, is_sample)
      values (pcode, new.rfq_id, new.id, new.client_id, new.region_id, r.title, r.site_location, svc, (select is_sample from clients where id = new.client_id))
      returning id into p;
    insert into project_services (project_id, line_no, service_code, description)
      select p, row_number() over (order by line_no), service_code, description from quotation_items where quotation_id = new.id and service_code is not null;
  end if;
  perform set_config('app.internal', '0', true);
  return null;
end $$;
create trigger quotations_after_write after insert or update on quotations for each row execute function app.quotations_after_write();

-- ---- projects
create function app.projects_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then return new; end if;
  if new.project_code <> old.project_code or new.client_id <> old.client_id or new.region_id <> old.region_id
     or new.quotation_id is distinct from old.quotation_id or new.primary_service_code <> old.primary_service_code then
    raise exception 'project code, client, region and service are immutable';
  end if;
  if new.status <> old.status then
    if (old.status, new.status) not in (
        ('planning','in_progress'), ('planning','on_hold'), ('planning','cancelled'),
        ('in_progress','work_completed'), ('in_progress','on_hold'), ('in_progress','cancelled'),
        ('on_hold','planning'), ('on_hold','in_progress'), ('on_hold','cancelled'),
        ('work_completed','completed'), ('work_completed','in_progress')) then
      raise exception 'a project cannot move from % to %', old.status, new.status;
    end if;
    if new.status = 'completed' then new.completed_on := app.today_riyadh(); end if;
    if new.status = 'in_progress' and new.start_date is null then new.start_date := app.today_riyadh(); end if;
  end if;
  if new.invoice_requested_at is distinct from old.invoice_requested_at then
    if new.status not in ('work_completed','completed') then raise exception 'completion must be verified before an invoice is requested'; end if;
    if app.uid() is not null and not app.has_perm('invoice_request.create', old.region_id) then raise exception 'only the Branch Manager may request an invoice'; end if;
    new.invoice_requested_by := app.uid();
  end if;
  return new;
end $$;
create trigger projects_before_write before insert or update on projects for each row execute function app.projects_before_write();
create trigger projects_touch before update on projects for each row execute function app.touch_updated_at();

create function app.project_docs_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    select region_id into new.region_id from projects where id = new.project_id;
    if new.region_id is null then raise exception 'unknown project'; end if;
    new.uploaded_by := app.uid();
    new.released := false; new.released_at := null; new.released_by := null;
  elsif new.released and not old.released then
    new.released_at := now(); new.released_by := app.uid();
  elsif old.released and not new.released then
    new.released_at := null; new.released_by := null;
  end if;
  return new;
end $$;
create trigger project_docs_before_write before insert or update on project_documents for each row execute function app.project_docs_before_write();

-- ---- invoices
create function app.recalc_invoice(p_id uuid) returns void
  language sql security definer set search_path = public, pg_temp as $$
  update invoices i set
    subtotal = coalesce(s.sub, 0),
    vat_amount = round(coalesce(s.sub, 0) * i.vat_rate, 2),
    total = coalesce(s.sub, 0) + round(coalesce(s.sub, 0) * i.vat_rate, 2)
  from (select sum(line_total) as sub from invoice_items where invoice_id = p_id) s where i.id = p_id $$;

create function app.invoice_items_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare iid uuid := coalesce(new.invoice_id, old.invoice_id); st text;
begin
  select status into st from invoices where id = iid;
  if st is distinct from 'draft' then raise exception 'an issued invoice cannot be edited'; end if;
  perform app.recalc_invoice(iid);
  return null;
end $$;
create trigger invoice_items_guard after insert or update or delete on invoice_items for each row execute function app.invoice_items_guard();

create function app.invoices_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare p record; yy text := app.yy();
begin
  if tg_op = 'INSERT' then
    select * into p from projects where id = new.project_id;
    if p.id is null then raise exception 'unknown project'; end if;
    if p.status not in ('work_completed','completed') or p.invoice_requested_at is null then
      raise exception 'the Branch Manager must verify completion and request the invoice first';
    end if;
    new.client_id := p.client_id; new.region_id := p.region_id;
    if new.invoice_no is null or new.invoice_no = '' then new.invoice_no := 'INV-' || yy || '-' || lpad(app.next_counter('inv:' || yy)::text, 4, '0'); end if;
    new.vat_rate := app.default_vat(); new.status := 'draft'; new.paid_amount := 0; new.created_by := app.uid();
    return new;
  end if;
  if new.invoice_no <> old.invoice_no or new.project_id <> old.project_id or new.client_id <> old.client_id then raise exception 'invoice identity is immutable'; end if;
  if old.status in ('void','paid') and new.status <> old.status then raise exception 'a % invoice cannot change status', old.status; end if;
  if new.status <> old.status then
    if old.status = 'draft' and new.status = 'issued' then
      if new.total <= 0 then raise exception 'an invoice needs at least one priced line'; end if;
      if new.issue_date is null then new.issue_date := app.today_riyadh(); end if;
      if new.due_date is null or new.due_date < new.issue_date then raise exception 'set a due date on or after the issue date'; end if;
    elsif new.status = 'void' then
      if old.paid_amount > 0 then raise exception 'an invoice with payments cannot be voided'; end if;
    elsif not (old.status in ('issued','partially_paid') and new.status in ('partially_paid','paid')) then
      raise exception 'an invoice cannot move from % to %', old.status, new.status;
    end if;
  elsif old.status <> 'draft'
        and (new.subtotal, new.vat_amount, new.total, new.issue_date, new.due_date) is distinct from (old.subtotal, old.vat_amount, old.total, old.issue_date, old.due_date) then
    raise exception 'an issued invoice cannot be edited';
  end if;
  return new;
end $$;
create trigger invoices_before_write before insert or update on invoices for each row execute function app.invoices_before_write();
create trigger invoices_touch before update on invoices for each row execute function app.touch_updated_at();

create function app.payments_before_insert() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare i record; yy text := app.yy();
begin
  select * into i from invoices where id = new.invoice_id for update;
  if i.status not in ('issued','partially_paid') then raise exception 'payments can only be recorded against an issued invoice'; end if;
  if i.paid_amount + new.amount > i.total then raise exception 'the payment exceeds the outstanding balance (%)', i.total - i.paid_amount; end if;
  new.receipt_no := 'RCT-' || yy || '-' || lpad(app.next_counter('rct:' || yy)::text, 4, '0');
  new.recorded_by := app.uid();
  return new;
end $$;
create trigger payments_before_insert before insert on payments for each row execute function app.payments_before_insert();

create function app.payments_after_insert() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update invoices set paid_amount = paid_amount + new.amount,
         status = case when paid_amount + new.amount >= total then 'paid' else 'partially_paid' end
   where id = new.invoice_id;
  return null;
end $$;
create trigger payments_after_insert after insert on payments for each row execute function app.payments_after_insert();

create function app.notices_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare i record;
begin
  if tg_op = 'INSERT' then
    select * into i from invoices where id = new.invoice_id;
    if i.id is null or i.status not in ('issued','partially_paid') then raise exception 'this invoice is not open for payment'; end if;
    if new.amount > i.total - i.paid_amount then raise exception 'the amount exceeds the outstanding balance'; end if;
    new.client_id := i.client_id; new.status := 'pending'; new.created_by := app.uid();
    return new;
  end if;
  if old.status <> 'pending' and new.status <> old.status then raise exception 'this notice has already been reviewed'; end if;
  if new.status <> old.status then new.reviewed_by := app.uid(); new.reviewed_at := now(); end if;
  return new;
end $$;
create trigger notices_before_write before insert or update on payment_notices for each row execute function app.notices_before_write();

-- ---- RFQ numbering by kind, project ownership check (replaces the function from migration 0006)
create or replace function app.rfqs_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare yy text := to_char(now() at time zone 'Asia/Riyadh', 'YY');
begin
  if tg_op = 'INSERT' then
    if new.rfq_no is null or new.rfq_no = '' then
      new.rfq_no := case when new.kind = 'service_request' then 'SRQ-' else 'RFQ-' end || yy || '-' ||
                    lpad(app.next_counter((case when new.kind = 'service_request' then 'srq:' else 'rfq:' end) || yy)::text, 4, '0');
    end if;
    if new.related_project_id is not null
       and not exists (select 1 from projects p where p.id = new.related_project_id and p.client_id = new.client_id) then
      raise exception 'the related project does not belong to this client';
    end if;
    return new;
  end if;

  if new.rfq_no <> old.rfq_no or new.client_id <> old.client_id or new.kind <> old.kind then raise exception 'rfq_no, kind and client are immutable'; end if;

  if app.uid() is not null and app.current_client_id() is not null and not app.has_perm('rfq.triage', null)
     and coalesce(current_setting('app.internal', true), '') <> '1' then
    if new.status <> 'cancelled' or old.status not in ('submitted','under_review')
       or (to_jsonb(new) - 'status' - 'status_note' - 'updated_at') <> (to_jsonb(old) - 'status' - 'status_note' - 'updated_at') then
      raise exception 'clients may only cancel an RFQ that has not been assigned';
    end if;
  end if;

  if new.status <> old.status then
    if not app.rfq_transition_ok(old.status, new.status) then raise exception 'an RFQ cannot move from % to %', old.status, new.status; end if;
    if new.status = 'assigned' and (new.assigned_region_id is null or new.assigned_manager_id is null) then raise exception 'assign a region and a manager first'; end if;
    if new.status = 'declined' and coalesce(trim(new.status_note), '') = '' then raise exception 'a reason is required to decline an RFQ'; end if;
    insert into rfq_events (rfq_id, actor_user_id, from_status, to_status, note) values (new.id, app.uid(), old.status, new.status, new.status_note);
  end if;
  return new;
end $$;

-- ================================================================ audit
select app.attach_audit('quotations');
select app.attach_audit('quotation_items');
select app.attach_audit('projects');
select app.attach_audit('project_documents');
select app.attach_audit('invoices');
select app.attach_audit('invoice_items');
select app.attach_audit('payments');
select app.attach_audit('payment_notices');

-- ================================================================ RLS
alter table quotations        enable row level security;
alter table quotation_items   enable row level security;
alter table projects          enable row level security;
alter table project_services  enable row level security;
alter table project_documents enable row level security;
alter table invoices          enable row level security;
alter table invoice_items     enable row level security;
alter table payments          enable row level security;
alter table payment_notices   enable row level security;

-- quotations: clients see only what was sent to them; the region and Head Office see drafts too
create policy quotations_select on quotations for select to app_user
  using ((client_id = app.current_client_id() and status in ('sent','accepted','rejected','expired'))
         or app.has_perm('quotation.read', region_id) or app.has_perm('estimation.manage', region_id));
create policy quotations_insert on quotations for insert to app_user
  with check (app.has_perm('estimation.manage', region_id));
create policy quotations_staff_update on quotations for update to app_user
  using (app.has_perm('estimation.manage', region_id) or app.has_perm('quotation.issue', null))
  with check (app.has_perm('estimation.manage', region_id) or app.has_perm('quotation.issue', null));
create policy quotations_client_decide on quotations for update to app_user
  using (client_id = app.current_client_id() and status = 'sent')
  with check (client_id = app.current_client_id() and status in ('accepted','rejected'));
create policy quotations_delete on quotations for delete to app_user
  using (status = 'draft' and app.has_perm('estimation.manage', region_id));

create policy quotation_items_select on quotation_items for select to app_user
  using (exists (select 1 from quotations q where q.id = quotation_id));
create policy quotation_items_write on quotation_items for all to app_user
  using (exists (select 1 from quotations q where q.id = quotation_id and app.has_perm('estimation.manage', q.region_id)))
  with check (exists (select 1 from quotations q where q.id = quotation_id and app.has_perm('estimation.manage', q.region_id)));

-- projects
create policy projects_select on projects for select to app_user
  using (client_id = app.current_client_id() or app.has_perm('project.read', region_id));
create policy projects_update on projects for update to app_user
  using (app.has_perm('project.manage', region_id) or app.has_perm('invoice_request.create', region_id))
  with check (app.has_perm('project.manage', region_id) or app.has_perm('invoice_request.create', region_id));

create policy project_services_select on project_services for select to app_user
  using (exists (select 1 from projects p where p.id = project_id));

create policy project_documents_select on project_documents for select to app_user
  using ((released and exists (select 1 from projects p where p.id = project_id and p.client_id = app.current_client_id()))
         or app.has_perm('project.read', region_id));
create policy project_documents_write on project_documents for all to app_user
  using (app.has_perm('project.manage', region_id) or app.has_perm('report.approve', region_id))
  with check (app.has_perm('project.manage', region_id) or app.has_perm('report.approve', region_id));

-- invoices: clients see issued ones; Accounts see all; regions see status only (no payment detail)
create policy invoices_select on invoices for select to app_user
  using ((status <> 'draft' and client_id = app.current_client_id())
         or app.has_perm('invoice.read', null)
         or (status <> 'draft' and app.has_perm('finance.region_status', region_id)));
create policy invoices_write on invoices for all to app_user
  using (app.has_perm('invoice.manage', null)) with check (app.has_perm('invoice.manage', null));

create policy invoice_items_select on invoice_items for select to app_user
  using (exists (select 1 from invoices i where i.id = invoice_id));
create policy invoice_items_write on invoice_items for all to app_user
  using (app.has_perm('invoice.manage', null)) with check (app.has_perm('invoice.manage', null));

create policy payments_select on payments for select to app_user
  using (app.has_perm('invoice.read', null)
         or exists (select 1 from invoices i where i.id = invoice_id and i.client_id = app.current_client_id()));
create policy payments_insert on payments for insert to app_user
  with check (app.has_perm('payment.manage', null));

create policy payment_notices_select on payment_notices for select to app_user
  using (client_id = app.current_client_id() or app.has_perm('payment.manage', null));
create policy payment_notices_client_insert on payment_notices for insert to app_user
  with check (app.current_client_id() is not null and created_by is not distinct from app.uid()
              and exists (select 1 from invoices i where i.id = invoice_id and i.client_id = app.current_client_id()));
create policy payment_notices_review on payment_notices for update to app_user
  using (app.has_perm('payment.manage', null)) with check (app.has_perm('payment.manage', null));

-- files: released project documents and payment proofs follow their parent rows
drop policy files_select on files;
create policy files_select on files for select to app_user
  using (uploaded_by = app.uid()
         or (region_id is not null and app.has_perm(read_perm, region_id))
         or (client_id is not null and client_id = app.current_client_id())
         or exists (select 1 from rfq_attachments a where a.file_id = files.id)
         or exists (select 1 from project_documents d where d.file_id = files.id)
         or exists (select 1 from payment_notices n where n.proof_file_id = files.id)
         or exists (select 1 from employees e where e.photo_file_id = files.id and e.user_id = app.uid())
         or exists (select 1 from employee_documents d where d.file_id = files.id and app.employee_user(d.employee_id) = app.uid()));

grant execute on all functions in schema app to app_user;
