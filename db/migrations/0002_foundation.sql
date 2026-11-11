-- Foundation: regions, branches, RBAC, profiles, audit log, settings, notifications, counters.
-- Authorisation model
--   * The app sets `app.user_id` for the transaction (see src/lib/db.ts withUser). Nothing else is trusted:
--     roles, regions and permissions are always looked up from the tables below.
--   * Helper functions are SECURITY DEFINER (owner bypasses RLS on authz tables) so policies cannot recurse.
--   * The runtime role app_user is NOT the table owner, so every policy applies to it.

create schema if not exists app;
grant usage on schema app to app_user;
-- Functions are executable by PUBLIC by default; make execution opt-in for every function app_owner ever creates.
alter default privileges for role app_owner revoke execute on functions from public;
alter default privileges for role app_owner in schema app grant execute on functions to app_user;

-- ---------------------------------------------------------------- structure
create table regions (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^REG-[0-9]{3}$'),
  short_code  text not null unique check (short_code ~ '^R[0-9]+$'),   -- used in project codes: NDT-003-R1-26-0001
  name        text not null,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table branches (
  id              uuid primary key default gen_random_uuid(),
  region_id       uuid references regions(id) on delete restrict,
  name            text not null,
  is_head_office  boolean not null default false,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint branches_head_office_has_no_region check ((is_head_office and region_id is null) or (not is_head_office and region_id is not null))
);
create unique index branches_region_name_uq on branches (region_id, name) where region_id is not null;
create unique index branches_head_office_name_uq on branches (name) where region_id is null;
create unique index branches_one_head_office_uq on branches ((true)) where is_head_office;

create table roles (
  id           uuid primary key default gen_random_uuid(),
  key          text not null unique,
  name         text not null,
  description  text,
  scope_type   text not null check (scope_type in ('global', 'region')),
  requires_2fa boolean not null default false,
  is_system    boolean not null default true,
  created_at   timestamptz not null default now()
);

create table permissions (
  id           uuid primary key default gen_random_uuid(),
  key          text not null unique check (key ~ '^[a-z_]+(\.[a-z_]+)+$'),
  module       text not null,
  description  text
);

create table role_permissions (
  role_id        uuid not null references roles(id) on delete cascade,
  permission_id  uuid not null references permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

create table profiles (
  user_id     text primary key references "user"(id) on delete cascade,
  full_name   text not null,
  mobile      text,
  is_active   boolean not null default true,
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table user_roles (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null references profiles(user_id) on delete cascade,
  role_id      uuid not null references roles(id) on delete restrict,
  region_id    uuid references regions(id) on delete restrict,   -- NULL = global assignment
  assigned_by  text,
  created_at   timestamptz not null default now()
);
create unique index user_roles_uq on user_roles (user_id, role_id, coalesce(region_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index user_roles_user_idx on user_roles (user_id);
create index user_roles_region_idx on user_roles (region_id);

create table audit_logs (
  id             bigint generated always as identity primary key,
  at             timestamptz not null default now(),
  actor_user_id  text,
  action         text not null,
  table_name     text,
  record_id      text,
  region_id      uuid,
  before         jsonb,
  after          jsonb,
  meta           jsonb
);
create index audit_logs_at_idx on audit_logs (at desc);
create index audit_logs_region_at_idx on audit_logs (region_id, at desc);
create index audit_logs_record_idx on audit_logs (table_name, record_id);
create index audit_logs_actor_idx on audit_logs (actor_user_id, at desc);

create table settings (
  id          uuid primary key default gen_random_uuid(),
  key         text not null,
  region_id   uuid references regions(id) on delete cascade,     -- NULL = company-wide default
  value       jsonb not null,
  updated_by  text,
  updated_at  timestamptz not null default now()
);
create unique index settings_uq on settings (key, coalesce(region_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null references "user"(id) on delete cascade,
  region_id    uuid references regions(id) on delete set null,
  type         text not null,
  title        text not null,
  body         text,
  entity_type  text,
  entity_id    text,
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index notifications_user_idx on notifications (user_id, read_at, created_at desc);

create table document_counters (
  scope       text primary key,
  last_value  bigint not null default 0
);

-- ---------------------------------------------------------------- session / authz helpers
create function app.uid() returns text
  language sql stable as $$ select nullif(current_setting('app.user_id', true), '') $$;

create function app.is_global() returns boolean
  language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from user_roles ur join profiles p on p.user_id = ur.user_id and p.is_active
    where ur.user_id = app.uid() and ur.region_id is null)
$$;

create function app.region_ids() returns uuid[]
  language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(distinct ur.region_id), '{}'::uuid[])
  from user_roles ur join profiles p on p.user_id = ur.user_id and p.is_active
  where ur.user_id = app.uid() and ur.region_id is not null
$$;

create function app.can_access_region(p_region uuid) returns boolean
  language sql stable security definer set search_path = public, pg_temp as $$
  select p_region is not null and (app.is_global() or p_region = any (app.region_ids()))
$$;

-- Does the current user hold permission p_key in p_region? Pass NULL to require a GLOBAL grant.
create function app.has_perm(p_key text, p_region uuid default null) returns boolean
  language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from user_roles ur
    join profiles pr on pr.user_id = ur.user_id and pr.is_active
    join role_permissions rp on rp.role_id = ur.role_id
    join permissions p on p.id = rp.permission_id
    where ur.user_id = app.uid() and p.key = p_key
      and (ur.region_id is null or ur.region_id = p_region))
$$;

-- Does the current user hold permission p_key in ANY scope? (for menus / generic gates, never for row access)
create function app.has_perm_any(p_key text) returns boolean
  language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from user_roles ur
    join profiles pr on pr.user_id = ur.user_id and pr.is_active
    join role_permissions rp on rp.role_id = ur.role_id
    join permissions p on p.id = rp.permission_id
    where ur.user_id = app.uid() and p.key = p_key)
$$;

-- ---------------------------------------------------------------- utility functions
create function app.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create function app.next_counter(p_scope text) returns bigint
  language sql security definer set search_path = public, pg_temp as $$
  insert into document_counters (scope, last_value) values (p_scope, 1)
  on conflict (scope) do update set last_value = document_counters.last_value + 1
  returning last_value
$$;

create function app.notify(p_user text, p_region uuid, p_type text, p_title text, p_body text default null,
                           p_entity_type text default null, p_entity_id text default null) returns uuid
  language sql security definer set search_path = public, pg_temp as $$
  insert into notifications (user_id, region_id, type, title, body, entity_type, entity_id)
  values (p_user, p_region, p_type, p_title, p_body, p_entity_type, p_entity_id) returning id
$$;

-- ---------------------------------------------------------------- audit
create function app.audit_row() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare rec jsonb; old_j jsonb; new_j jsonb; reg uuid;
begin
  if tg_op = 'INSERT' then new_j := to_jsonb(new); rec := new_j;
  elsif tg_op = 'UPDATE' then old_j := to_jsonb(old); new_j := to_jsonb(new); rec := new_j;
  else old_j := to_jsonb(old); rec := old_j; end if;
  begin
    reg := case when tg_table_name = 'regions' then (rec->>'id')::uuid else nullif(rec->>'region_id', '')::uuid end;
  exception when others then reg := null; end;
  insert into audit_logs (actor_user_id, action, table_name, record_id, region_id, before, after)
  values (app.uid(), tg_op, tg_table_name, coalesce(rec->>'id', rec->>'user_id'), reg, old_j, new_j);
  return null;
end $$;

create function app.attach_audit(p_table regclass) returns void language plpgsql as $$
begin
  execute format('create trigger audit_row after insert or update or delete on %s for each row execute function app.audit_row()', p_table);
end $$;

-- Application-level events (sign-in, 2FA enabled, export...) that are not row changes.
create function app.audit_event(p_action text, p_region uuid default null, p_meta jsonb default null,
                                p_table text default null, p_record text default null) returns void
  language sql security definer set search_path = public, pg_temp as $$
  insert into audit_logs (actor_user_id, action, table_name, record_id, region_id, meta)
  values (app.uid(), p_action, p_table, p_record, p_region, p_meta)
$$;

create function app.audit_immutable() returns trigger language plpgsql as $$
begin raise exception 'audit_logs is append-only'; end $$;
create trigger audit_logs_no_update before update or delete on audit_logs
  for each row execute function app.audit_immutable();
create trigger audit_logs_no_truncate before truncate on audit_logs
  for each statement execute function app.audit_immutable();

select app.attach_audit('regions');
select app.attach_audit('branches');
select app.attach_audit('roles');
select app.attach_audit('role_permissions');
select app.attach_audit('profiles');
select app.attach_audit('user_roles');
select app.attach_audit('settings');

-- ---------------------------------------------------------------- integrity triggers
create trigger regions_touch before update on regions for each row execute function app.touch_updated_at();
create trigger branches_touch before update on branches for each row execute function app.touch_updated_at();
create trigger profiles_touch before update on profiles for each row execute function app.touch_updated_at();
create trigger settings_touch before update on settings for each row execute function app.touch_updated_at();

-- A global role has no region; a regional role must have one.
create function app.user_roles_scope_check() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare r_scope text;
begin
  select scope_type into r_scope from roles where id = new.role_id;
  if r_scope = 'global' and new.region_id is not null then
    raise exception 'role is global; region_id must be NULL';
  elsif r_scope = 'region' and new.region_id is null then
    raise exception 'role is regional; region_id is required';
  end if;
  return new;
end $$;
create trigger user_roles_scope before insert or update on user_roles
  for each row execute function app.user_roles_scope_check();

-- Users may edit their own name/mobile, but only user administrators may (de)activate accounts.
create function app.profiles_guard() returns trigger language plpgsql as $$
begin
  if new.user_id <> old.user_id then raise exception 'user_id is immutable'; end if;
  if new.is_active is distinct from old.is_active and not app.has_perm_any('user.manage') then
    raise exception 'only user administrators may change account status';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on profiles for each row execute function app.profiles_guard();

-- ---------------------------------------------------------------- RLS (default deny; app_user is not the owner)
alter table regions           enable row level security;
alter table branches          enable row level security;
alter table roles             enable row level security;
alter table permissions       enable row level security;
alter table role_permissions  enable row level security;
alter table profiles          enable row level security;
alter table user_roles        enable row level security;
alter table audit_logs        enable row level security;
alter table settings          enable row level security;
alter table notifications     enable row level security;
alter table document_counters enable row level security;   -- no policies: only app.next_counter() touches it

create policy regions_select on regions for select to app_user using (app.can_access_region(id));
create policy regions_write  on regions for all to app_user
  using (app.has_perm('region.manage', id)) with check (app.has_perm('region.manage', id));

create policy branches_select on branches for select to app_user
  using ((region_id is null and app.uid() is not null) or app.can_access_region(region_id));
create policy branches_write on branches for all to app_user
  using (app.has_perm('region.manage', region_id)) with check (app.has_perm('region.manage', region_id));

create policy roles_select on roles for select to app_user using (app.uid() is not null);
create policy roles_write  on roles for all to app_user
  using (app.has_perm('role.manage', null)) with check (app.has_perm('role.manage', null));
create policy permissions_select on permissions for select to app_user using (app.uid() is not null);
create policy permissions_write  on permissions for all to app_user
  using (app.has_perm('role.manage', null)) with check (app.has_perm('role.manage', null));
create policy role_permissions_select on role_permissions for select to app_user using (app.uid() is not null);
create policy role_permissions_write  on role_permissions for all to app_user
  using (app.has_perm('role.manage', null)) with check (app.has_perm('role.manage', null));

create policy user_roles_select on user_roles for select to app_user
  using (user_id = app.uid() or app.has_perm('user.read', region_id));
create policy user_roles_write on user_roles for all to app_user
  using (app.has_perm('user.manage', region_id)) with check (app.has_perm('user.manage', region_id));

create policy profiles_select on profiles for select to app_user
  using (user_id = app.uid()
         or app.has_perm('user.read', null)
         or exists (select 1 from user_roles ur where ur.user_id = profiles.user_id and app.has_perm('user.read', ur.region_id)));
create policy profiles_self_update on profiles for update to app_user
  using (user_id = app.uid()) with check (user_id = app.uid());
create policy profiles_admin_write on profiles for all to app_user
  using (app.has_perm('user.manage', null)) with check (app.has_perm('user.manage', null));

create policy audit_logs_select on audit_logs for select to app_user using (app.has_perm('audit.read', region_id));

create policy settings_select on settings for select to app_user
  using (app.uid() is not null and (region_id is null or app.can_access_region(region_id)));
create policy settings_write on settings for all to app_user
  using (app.has_perm('settings.manage', region_id)) with check (app.has_perm('settings.manage', region_id));

create policy notifications_own on notifications for all to app_user
  using (user_id = app.uid()) with check (user_id = app.uid());

-- ---------------------------------------------------------------- grants (default privileges already grant DML; tighten)
revoke insert, update, delete, truncate on audit_logs from app_user;
revoke all on document_counters from app_user;
revoke execute on all functions in schema app from public;
grant execute on all functions in schema app to app_user;
