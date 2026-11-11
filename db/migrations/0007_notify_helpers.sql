-- Notification fan-out helpers. They run as the table owner because the caller (a client, or a regional user)
-- cannot read the recipients' profiles or contacts themselves.

-- Everyone holding a role (e.g. every active Super Admin).
create function app.notify_role(p_role text, p_type text, p_title text, p_body text default null,
                                p_entity_type text default null, p_entity_id text default null) returns integer
  language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  insert into notifications (user_id, region_id, type, title, body, entity_type, entity_id)
  select distinct ur.user_id, null, p_type, p_title, p_body, p_entity_type, p_entity_id
    from user_roles ur join roles r on r.id = ur.role_id join profiles p on p.user_id = ur.user_id and p.is_active
   where r.key = p_role;
  get diagnostics n = row_count;
  return n;
end $$;

-- Every active sign-in contact of a client company.
create function app.notify_client(p_client uuid, p_type text, p_title text, p_body text default null,
                                  p_entity_type text default null, p_entity_id text default null) returns integer
  language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  insert into notifications (user_id, region_id, type, title, body, entity_type, entity_id)
  select cc.user_id, null, p_type, p_title, p_body, p_entity_type, p_entity_id
    from client_contacts cc join profiles p on p.user_id = cc.user_id and p.is_active
   where cc.client_id = p_client and cc.user_id is not null;
  get diagnostics n = row_count;
  return n;
end $$;

grant execute on all functions in schema app to app_user;
