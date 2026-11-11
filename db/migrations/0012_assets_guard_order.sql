-- Check the "region changes only through a transfer" rule first, so the user gets the real reason
-- rather than a side effect (e.g. the custodian no longer being in the new region).
create or replace function app.assets_before_write() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; short text;
begin
  if tg_op = 'UPDATE' then
    if new.asset_tag <> old.asset_tag or new.qr_token <> old.qr_token or new.type_id <> old.type_id then
      raise exception 'asset tag, QR code and type are immutable';
    end if;
    if new.region_id <> old.region_id and coalesce(current_setting('app.internal', true), '') <> '1' then
      raise exception 'an asset changes region only through an approved transfer';
    end if;
    if old.status = 'disposed' and new.status <> 'disposed' then raise exception 'a disposed asset cannot be brought back'; end if;
  end if;

  select et.*, c.code as cat_code into t from equipment_types et join equipment_categories c on c.id = et.category_id where et.id = new.type_id;
  if t.id is null then raise exception 'unknown equipment type'; end if;
  if not exists (select 1 from branches b where b.id = new.branch_id and b.region_id = new.region_id) then raise exception 'branch does not belong to the selected region'; end if;
  if new.custodian_employee_id is not null
     and not exists (select 1 from employees e where e.id = new.custodian_employee_id and e.region_id = new.region_id) then
    raise exception 'the custodian must be an employee of the same region';
  end if;
  if t.tracking_mode = 'serialized' and new.quantity <> 1 then raise exception 'a serialised item has quantity 1; register each unit separately'; end if;

  if tg_op = 'INSERT' and (new.asset_tag is null or new.asset_tag = '') then
    select short_code into short from regions where id = new.region_id;
    new.asset_tag := replace(t.cat_code, '-', '') || '-' || short || '-' || lpad(app.next_counter('asset:' || short)::text, 6, '0');
  end if;
  return new;
end $$;
