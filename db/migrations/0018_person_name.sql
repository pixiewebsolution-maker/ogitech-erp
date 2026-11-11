-- Names of the people who submitted and reviewed a report must show for everyone allowed to read the report (QA/QC, the client),
-- though they cannot read each other's profiles.
create function app.person_name(p_user text) returns text
  language sql stable security definer set search_path = public, pg_temp as $$
  select full_name from profiles where user_id = p_user $$;
grant execute on function app.person_name(text) to app_user;
