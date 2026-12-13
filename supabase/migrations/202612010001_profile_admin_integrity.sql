-- Additive hardening for auth/profile administration and legacy identity FKs.
-- This migration never drops tables or rows. It aborts before changing FKs if
-- public.users is no longer empty or if any child identity cannot map to profiles.id.
begin;

do $$
declare
  item record;
  table_oid oid;
  column_no smallint;
  column_type oid;
  snapshot_column_no smallint;
  snapshot_column_type oid;
  orphan_count bigint;
  snapshot_mismatch_count bigint;
  legacy_count bigint;
  bad_fk text;
begin
  if to_regclass('public.profiles') is null then
    raise exception 'Se requiere public.profiles; no se modificó ninguna referencia.';
  end if;
  if to_regclass('public.users') is null then
    raise exception 'No existe public.users; se detiene para revisar las ocho FK antes de migrar.';
  end if;
  execute 'select count(*) from public.users' into legacy_count;
  if legacy_count <> 0 then
    raise exception 'public.users contiene % filas; se detiene para mapearlas antes de reemplazar FK.', legacy_count;
  end if;

  for item in
    select * from (values
      ('audit_logs','actor_user_id','actor_user_id_snapshot'),
      ('incident_assignments','assigned_by_user_id','assigned_by_user_id_snapshot'),
      ('incident_assignments','assigned_to_user_id','assigned_to_user_id_snapshot'),
      ('incident_comments','author_user_id','author_user_id_snapshot'),
      ('obstacle_status_history','changed_by_user_id','changed_by_user_id_snapshot'),
      ('robot_status_history','changed_by_user_id','changed_by_user_id_snapshot'),
      ('system_settings','updated_by_user_id','updated_by_user_id_snapshot'),
      ('user_sessions','user_id','user_id_snapshot')
    ) as refs(table_name, column_name, snapshot_column)
  loop
    table_oid := to_regclass(format('public.%I', item.table_name));
    if table_oid is null then
      raise exception 'Falta public.%; no se modificó ninguna referencia.', item.table_name;
    end if;
    select a.attnum, a.atttypid into column_no, column_type
    from pg_attribute a
    where a.attrelid = table_oid and a.attname = item.column_name and a.attnum > 0 and not a.attisdropped;
    if column_no is null or column_type <> 'uuid'::regtype then
      raise exception 'public.%.% no existe o no es uuid; se detiene sin migrar FK.', item.table_name, item.column_name;
    end if;

    select c.conname into bad_fk
    from pg_constraint c
    where c.conrelid = table_oid and c.contype = 'f'
      and column_no = any(c.conkey)
      and (cardinality(c.conkey) <> 1 or c.confrelid not in ('public.users'::regclass, 'public.profiles'::regclass))
    limit 1;
    if bad_fk is not null then
      raise exception 'La FK % en public.%.% no apunta a public.users/profiles o es compuesta; se detiene.', bad_fk, item.table_name, item.column_name;
    end if;
    bad_fk := null;

    execute format(
      'select count(*) from public.%I child where child.%I is not null and not exists (select 1 from public.profiles p where p.id = child.%I)',
      item.table_name, item.column_name, item.column_name
    ) into orphan_count;
    if orphan_count <> 0 then
      raise exception 'public.%.% tiene % referencias sin perfil coincidente; se detiene sin borrar ni reescribir IDs.', item.table_name, item.column_name, orphan_count;
    end if;

    select a.attnum, a.atttypid into snapshot_column_no, snapshot_column_type
    from pg_attribute a
    where a.attrelid = table_oid and a.attname = item.snapshot_column and a.attnum > 0 and not a.attisdropped;
    if snapshot_column_no is not null then
      if snapshot_column_type <> 'uuid'::regtype then
        raise exception 'public.%.% ya existe pero no es uuid; se detiene para proteger el snapshot.', item.table_name, item.snapshot_column;
      end if;
      execute format(
        'select count(*) from public.%I child where child.%I is not null and child.%I is not null and child.%I is distinct from child.%I',
        item.table_name, item.column_name, item.snapshot_column, item.column_name, item.snapshot_column
      ) into snapshot_mismatch_count;
      if snapshot_mismatch_count <> 0 then
        raise exception 'public.%.% contiene % snapshots distintos a su referencia activa; se detiene sin alterar el historial.', item.table_name, item.snapshot_column, snapshot_mismatch_count;
      end if;
    end if;
  end loop;
end;
$$;

alter table public.incident_assignments add column if not exists assigned_by_username text;
alter table public.audit_logs add column if not exists actor_user_id_snapshot uuid;
alter table public.incident_assignments add column if not exists assigned_by_user_id_snapshot uuid;
alter table public.incident_assignments add column if not exists assigned_to_user_id_snapshot uuid;
alter table public.incident_comments add column if not exists author_user_id_snapshot uuid;
alter table public.obstacle_status_history add column if not exists changed_by_username text;
alter table public.obstacle_status_history add column if not exists changed_by_user_id_snapshot uuid;
alter table public.robot_status_history add column if not exists changed_by_username text;
alter table public.robot_status_history add column if not exists changed_by_user_id_snapshot uuid;
alter table public.system_settings add column if not exists updated_by_username text;
alter table public.system_settings add column if not exists updated_by_user_id_snapshot uuid;
alter table public.user_sessions add column if not exists user_id_snapshot uuid;

-- Store readable identity snapshots before a later account deletion can null FKs.
update public.audit_logs l set actor_username = coalesce(nullif(btrim(l.actor_username),''), nullif(btrim(p.full_name),''), p.email, p.id::text)
from public.profiles p where l.actor_user_id = p.id and nullif(btrim(l.actor_username),'') is null;
update public.audit_logs set actor_user_id_snapshot = actor_user_id where actor_user_id is not null and actor_user_id_snapshot is null;
update public.incident_comments c set author_username = coalesce(nullif(btrim(c.author_username),''), nullif(btrim(p.full_name),''), p.email, p.id::text)
from public.profiles p where c.author_user_id = p.id and nullif(btrim(c.author_username),'') is null;
update public.incident_comments set author_user_id_snapshot = author_user_id where author_user_id is not null and author_user_id_snapshot is null;
update public.incident_assignments a set assigned_by_username = coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text)
from public.profiles p where a.assigned_by_user_id = p.id and nullif(btrim(a.assigned_by_username),'') is null;
update public.incident_assignments set assigned_by_user_id_snapshot = assigned_by_user_id where assigned_by_user_id is not null and assigned_by_user_id_snapshot is null;
update public.incident_assignments a set assigned_to_username = coalesce(nullif(btrim(a.assigned_to_username),''), nullif(btrim(p.full_name),''), p.email, p.id::text)
from public.profiles p where a.assigned_to_user_id = p.id and nullif(btrim(a.assigned_to_username),'') is null;
update public.incident_assignments set assigned_to_user_id_snapshot = assigned_to_user_id where assigned_to_user_id is not null and assigned_to_user_id_snapshot is null;
update public.obstacle_status_history h set changed_by_username = coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text)
from public.profiles p where h.changed_by_user_id = p.id and nullif(btrim(h.changed_by_username),'') is null;
update public.obstacle_status_history set changed_by_user_id_snapshot = changed_by_user_id where changed_by_user_id is not null and changed_by_user_id_snapshot is null;
update public.robot_status_history h set changed_by_username = coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text)
from public.profiles p where h.changed_by_user_id = p.id and nullif(btrim(h.changed_by_username),'') is null;
update public.robot_status_history set changed_by_user_id_snapshot = changed_by_user_id where changed_by_user_id is not null and changed_by_user_id_snapshot is null;
update public.system_settings s set updated_by_username = coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text)
from public.profiles p where s.updated_by_user_id = p.id and nullif(btrim(s.updated_by_username),'') is null;
update public.system_settings set updated_by_user_id_snapshot = updated_by_user_id where updated_by_user_id is not null and updated_by_user_id_snapshot is null;
update public.user_sessions s set user_id_snapshot = s.user_id where s.user_id is not null and s.user_id_snapshot is null;

-- Replace only the eight legacy identity FKs, making historical rows survive account deletion.
do $$
declare
  item record;
  table_oid oid;
  column_no smallint;
  existing_fk record;
  constraint_name text;
begin
  for item in
    select * from (values
      ('audit_logs','actor_user_id'),
      ('incident_assignments','assigned_by_user_id'),
      ('incident_assignments','assigned_to_user_id'),
      ('incident_comments','author_user_id'),
      ('obstacle_status_history','changed_by_user_id'),
      ('robot_status_history','changed_by_user_id'),
      ('system_settings','updated_by_user_id'),
      ('user_sessions','user_id')
    ) as refs(table_name, column_name)
  loop
    table_oid := to_regclass(format('public.%I', item.table_name));
    select a.attnum into column_no from pg_attribute a
    where a.attrelid = table_oid and a.attname = item.column_name and a.attnum > 0 and not a.attisdropped;

    for existing_fk in
      select c.conname, c.confrelid
      from pg_constraint c
      where c.conrelid = table_oid and c.contype = 'f' and column_no = any(c.conkey)
    loop
      if existing_fk.confrelid = 'public.users'::regclass or existing_fk.confrelid = 'public.profiles'::regclass then
        execute format('alter table public.%I drop constraint %I', item.table_name, existing_fk.conname);
      end if;
    end loop;

    execute format('alter table public.%I alter column %I drop not null', item.table_name, item.column_name);
    constraint_name := format('fk_%s_%s_profiles', item.table_name, item.column_name);
    execute format('alter table public.%I add constraint %I foreign key (%I) references public.profiles(id) on delete set null not valid', item.table_name, constraint_name, item.column_name);
    execute format('alter table public.%I validate constraint %I', item.table_name, constraint_name);
  end loop;
end;
$$;

create or replace function public.exceptionops_protect_last_active_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  other_active_admins bigint;
begin
  if tg_op = 'UPDATE' then
    if old.role = 'admin' and old.is_active
       and (new.role is distinct from 'admin' or new.is_active is distinct from true) then
      if current_setting('transaction_isolation') <> 'read committed' then
        raise exception 'La protección del último administrador requiere aislamiento READ COMMITTED.' using errcode = '25001';
      end if;
      perform pg_catalog.pg_advisory_xact_lock(728431905221::bigint);
      select count(*) into other_active_admins
      from public.profiles p
      where p.id <> old.id and p.role = 'admin' and p.is_active = true;
      if other_active_admins = 0 then
        raise exception 'No se puede desactivar ni degradar al último administrador activo.' using errcode = '23514';
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' and old.role = 'admin' and old.is_active then
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'La protección del último administrador requiere aislamiento READ COMMITTED.' using errcode = '25001';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(728431905221::bigint);
    select count(*) into other_active_admins
    from public.profiles p
    where p.id <> old.id and p.role = 'admin' and p.is_active = true;
    if other_active_admins = 0 then
      raise exception 'No se puede eliminar al último administrador activo.' using errcode = '23514';
    end if;
  end if;
  return old;
end;
$$;
revoke all on function public.exceptionops_protect_last_active_admin() from public, anon, authenticated;
drop trigger if exists exceptionops_protect_last_admin_update on public.profiles;
create trigger exceptionops_protect_last_admin_update
before update of role, is_active on public.profiles
for each row execute function public.exceptionops_protect_last_active_admin();
drop trigger if exists exceptionops_protect_last_admin_delete on public.profiles;
create trigger exceptionops_protect_last_admin_delete
before delete on public.profiles
for each row execute function public.exceptionops_protect_last_active_admin();

create or replace function public.exceptionops_snapshot_profile_references()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  identity_label text := coalesce(nullif(btrim(old.full_name), ''), old.email, old.id::text);
  actor_id uuid := auth.uid();
  actor_label text;
begin
  update public.audit_logs set actor_user_id_snapshot = coalesce(actor_user_id_snapshot, actor_user_id),
    actor_username = coalesce(nullif(btrim(actor_username),''), identity_label)
  where actor_user_id = old.id;
  update public.incident_comments set author_user_id_snapshot = coalesce(author_user_id_snapshot, author_user_id),
    author_username = coalesce(nullif(btrim(author_username),''), identity_label)
  where author_user_id = old.id;
  update public.incident_assignments
  set assigned_by_user_id_snapshot = case when assigned_by_user_id = old.id then coalesce(assigned_by_user_id_snapshot, assigned_by_user_id) else assigned_by_user_id_snapshot end,
      assigned_to_user_id_snapshot = case when assigned_to_user_id = old.id then coalesce(assigned_to_user_id_snapshot, assigned_to_user_id) else assigned_to_user_id_snapshot end,
      assigned_by_username = case when assigned_by_user_id = old.id then coalesce(nullif(btrim(assigned_by_username),''), identity_label) else assigned_by_username end,
      assigned_to_username = case when assigned_to_user_id = old.id then coalesce(nullif(btrim(assigned_to_username),''), identity_label) else assigned_to_username end
  where assigned_by_user_id = old.id or assigned_to_user_id = old.id;
  update public.obstacle_status_history set changed_by_user_id_snapshot = coalesce(changed_by_user_id_snapshot, changed_by_user_id),
    changed_by_username = coalesce(nullif(btrim(changed_by_username),''), identity_label)
  where changed_by_user_id = old.id;
  update public.robot_status_history set changed_by_user_id_snapshot = coalesce(changed_by_user_id_snapshot, changed_by_user_id),
    changed_by_username = coalesce(nullif(btrim(changed_by_username),''), identity_label)
  where changed_by_user_id = old.id;
  update public.system_settings set updated_by_user_id_snapshot = coalesce(updated_by_user_id_snapshot, updated_by_user_id),
    updated_by_username = coalesce(nullif(btrim(updated_by_username),''), identity_label)
  where updated_by_user_id = old.id;
  update public.user_sessions set user_id_snapshot = coalesce(user_id_snapshot, user_id)
  where user_id = old.id;

  select coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text) into actor_label
  from public.profiles p where p.id = actor_id;
  insert into public.audit_logs(actor_user_id, actor_username, action, resource_type, resource_id, outcome, details)
  values (actor_id, coalesce(actor_label, 'Supabase'), 'delete', 'profile', old.id::text, 'success',
          jsonb_build_object('email_snapshot', old.email, 'full_name_snapshot', old.full_name, 'source', 'profile_delete_trigger'));
  return old;
end;
$$;
revoke all on function public.exceptionops_snapshot_profile_references() from public, anon, authenticated;
drop trigger if exists exceptionops_snapshot_profile_references on public.profiles;
create trigger exceptionops_snapshot_profile_references
before delete on public.profiles
for each row execute function public.exceptionops_snapshot_profile_references();

create or replace function public.exceptionops_audit_profile_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_label text;
  action_name text;
begin
  if old.role is not distinct from new.role
     and old.is_active is not distinct from new.is_active
     and old.admin_approved_at is not distinct from new.admin_approved_at
     and old.full_name is not distinct from new.full_name then
    return new;
  end if;

  select coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text) into actor_label
  from public.profiles p where p.id = actor_id;
  action_name := case when old.role is distinct from new.role or old.is_active is distinct from new.is_active
    or old.admin_approved_at is distinct from new.admin_approved_at then 'update_access' else 'update_profile' end;
  insert into public.audit_logs(actor_user_id, actor_username, action, resource_type, resource_id, outcome, details)
  values (actor_id, coalesce(actor_label, 'Supabase'), action_name, 'profile', new.id::text, 'success',
          jsonb_build_object('role_before', old.role, 'role_after', new.role,
            'active_before', old.is_active, 'active_after', new.is_active,
            'approval_before', old.admin_approved_at, 'approval_after', new.admin_approved_at,
            'full_name_changed', old.full_name is distinct from new.full_name));
  return new;
end;
$$;
revoke all on function public.exceptionops_audit_profile_changes() from public, anon, authenticated;
drop trigger if exists exceptionops_audit_profile_changes on public.profiles;
create trigger exceptionops_audit_profile_changes
after update of role, is_active, admin_approved_at, full_name on public.profiles
for each row execute function public.exceptionops_audit_profile_changes();

create or replace function public.exceptionops_validate_identity_writes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  actor_label text;
begin
  if caller_id is null then return new; end if;
  if tg_table_name = 'incident_comments' then
    if tg_op = 'INSERT' and new.author_user_id is distinct from caller_id then
      raise exception 'El autor del comentario debe ser el usuario autenticado.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.author_user_id is distinct from old.author_user_id then
      raise exception 'No se puede reasignar el autor de un comentario.' using errcode = '42501';
    end if;
    select coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text) into actor_label
    from public.profiles p where p.id = caller_id;
    if actor_label is null then
      raise exception 'No se encontró el perfil del autor del comentario.' using errcode = '42501';
    end if;
    new.author_username := actor_label;
    new.author_user_id_snapshot := caller_id;
  elsif tg_table_name = 'incident_assignments' then
    if tg_op = 'INSERT' and new.assigned_by_user_id is distinct from caller_id then
      raise exception 'El asignador debe ser el usuario autenticado.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.assigned_by_user_id is distinct from old.assigned_by_user_id then
      raise exception 'No se puede reasignar el autor de una asignación.' using errcode = '42501';
    end if;
    select coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text) into actor_label
    from public.profiles p where p.id = caller_id;
    if actor_label is null then
      raise exception 'No se encontró el perfil del asignador.' using errcode = '42501';
    end if;
    new.assigned_by_username := actor_label;
    new.assigned_by_user_id_snapshot := caller_id;
    new.assigned_to_user_id_snapshot := new.assigned_to_user_id;
    if new.assigned_to_user_id is not null then
      select coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text) into new.assigned_to_username
      from public.profiles p where p.id = new.assigned_to_user_id;
    end if;
  elsif tg_table_name in ('robot_status_history','obstacle_status_history') then
    if new.changed_by_user_id is distinct from caller_id then
      raise exception 'El actor del historial debe ser el usuario autenticado.' using errcode = '42501';
    end if;
    select coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text) into actor_label
    from public.profiles p where p.id = caller_id;
    if actor_label is null then
      raise exception 'No se encontró el perfil del actor del historial.' using errcode = '42501';
    end if;
    new.changed_by_username := actor_label;
    new.changed_by_user_id_snapshot := caller_id;
  elsif tg_table_name = 'system_settings' then
    if new.updated_by_user_id is distinct from caller_id then
      raise exception 'El actor de la configuración debe ser el usuario autenticado.' using errcode = '42501';
    end if;
    select coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text) into actor_label
    from public.profiles p where p.id = caller_id;
    if actor_label is null then
      raise exception 'No se encontró el perfil del actor de configuración.' using errcode = '42501';
    end if;
    new.updated_by_username := actor_label;
    new.updated_by_user_id_snapshot := caller_id;
  elsif tg_table_name = 'audit_logs' then
    if new.actor_user_id is distinct from caller_id then
      raise exception 'El actor de auditoría debe ser el usuario autenticado.' using errcode = '42501';
    end if;
    select coalesce(nullif(btrim(p.full_name),''), p.email, p.id::text) into actor_label
    from public.profiles p where p.id = caller_id;
    if actor_label is null then
      raise exception 'No se encontró un perfil activo para la auditoría.' using errcode = '42501';
    end if;
    new.actor_username := actor_label;
    new.actor_user_id_snapshot := caller_id;
    new.occurred_at := pg_catalog.clock_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function public.exceptionops_validate_identity_writes() from public, anon, authenticated;
drop trigger if exists exceptionops_comments_identity on public.incident_comments;
create trigger exceptionops_comments_identity before insert or update on public.incident_comments
for each row execute function public.exceptionops_validate_identity_writes();
drop trigger if exists exceptionops_assignments_identity on public.incident_assignments;
create trigger exceptionops_assignments_identity before insert or update on public.incident_assignments
for each row execute function public.exceptionops_validate_identity_writes();
drop trigger if exists exceptionops_obstacle_history_identity on public.obstacle_status_history;
create trigger exceptionops_obstacle_history_identity before insert on public.obstacle_status_history
for each row execute function public.exceptionops_validate_identity_writes();
drop trigger if exists exceptionops_robot_history_identity on public.robot_status_history;
create trigger exceptionops_robot_history_identity before insert on public.robot_status_history
for each row execute function public.exceptionops_validate_identity_writes();
drop trigger if exists exceptionops_settings_identity on public.system_settings;
create trigger exceptionops_settings_identity before insert or update on public.system_settings
for each row execute function public.exceptionops_validate_identity_writes();
drop trigger if exists exceptionops_audit_identity on public.audit_logs;
create trigger exceptionops_audit_identity before insert on public.audit_logs
for each row execute function public.exceptionops_validate_identity_writes();

notify pgrst, 'reload schema';
commit;
