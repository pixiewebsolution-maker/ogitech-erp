-- Fix: an untyped NULL in the SELECT list of INSERT ... SELECT is resolved as text, which cannot be stored in the
-- uuid column region_id. Cast it explicitly.
create or replace function app.notify_role(p_role text, p_type text, p_title text, p_body text default null,
                                           p_entity_type text default null, p_entity_id text default null) returns integer
  language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  insert into notifications (user_id, region_id, type, title, body, entity_type, entity_id)
  select distinct ur.user_id, null::uuid, p_type, p_title, p_body, p_entity_type, p_entity_id
    from user_roles ur join roles r on r.id = ur.role_id join profiles p on p.user_id = ur.user_id and p.is_active
   where r.key = p_role;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function app.notify_client(p_client uuid, p_type text, p_title text, p_body text default null,
                                             p_entity_type text default null, p_entity_id text default null) returns integer
  language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  insert into notifications (user_id, region_id, type, title, body, entity_type, entity_id)
  select cc.user_id, null::uuid, p_type, p_title, p_body, p_entity_type, p_entity_id
    from client_contacts cc join profiles p on p.user_id = cc.user_id and p.is_active
   where cc.client_id = p_client and cc.user_id is not null;
  get diagnostics n = row_count;
  return n;
end $$;
