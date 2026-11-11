-- The receiving region must be able to see WHAT is coming to it before the item is in its register. It cannot read the
-- asset (that belongs to the sending region until receipt), so the transfer keeps its own snapshot of the tag and name.
alter table asset_transfers add column asset_tag text, add column asset_name text;

update asset_transfers t set asset_tag = a.asset_tag, asset_name = a.name from assets a where a.id = t.asset_id;

create function app.transfers_snapshot() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  select asset_tag, name into new.asset_tag, new.asset_name from assets where id = new.asset_id;
  return new;
end $$;
create trigger transfers_snapshot before insert on asset_transfers for each row execute function app.transfers_snapshot();

alter table asset_transfers alter column asset_tag set not null, alter column asset_name set not null;
