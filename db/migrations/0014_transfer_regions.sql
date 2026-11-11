-- A region can read only its own row in `regions`, so a transfer between two regions cannot be listed with joins to
-- `regions` (the other region would silently drop out). The transfer keeps a snapshot of both regions' names, and a
-- small directory function lets a region choose where to send an item without opening up the regions table.
alter table asset_transfers
  add column from_region_code text, add column from_region_name text,
  add column to_region_code text, add column to_region_name text;

update asset_transfers t set from_region_code = f.code, from_region_name = f.name, to_region_code = d.code, to_region_name = d.name
  from regions f, regions d where f.id = t.from_region_id and d.id = t.to_region_id;

create or replace function app.transfers_snapshot() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  select asset_tag, name into new.asset_tag, new.asset_name from assets where id = new.asset_id;
  select code, name into new.from_region_code, new.from_region_name from regions where id = new.from_region_id;
  select code, name into new.to_region_code, new.to_region_name from regions where id = new.to_region_id;
  return new;
end $$;

alter table asset_transfers
  alter column from_region_code set not null, alter column from_region_name set not null,
  alter column to_region_code set not null, alter column to_region_name set not null;

create function app.region_directory() returns table (id uuid, code text, name text)
  language sql stable security definer set search_path = public, pg_temp as $$
  select id, code, name from regions where is_active order by sort_order $$;
grant execute on function app.region_directory() to app_user;
