-- The profile guard must restrict signed-in users, but not trusted maintenance (migrations, seed, support
-- scripts run as app_owner with no app.user_id). Anonymous app_user contexts are already blocked by RLS.
create or replace function app.profiles_guard() returns trigger language plpgsql as $$
begin
  if new.user_id <> old.user_id then raise exception 'user_id is immutable'; end if;
  if app.uid() is not null
     and new.is_active is distinct from old.is_active
     and not app.has_perm_any('user.manage') then
    raise exception 'only user administrators may change account status';
  end if;
  return new;
end $$;
