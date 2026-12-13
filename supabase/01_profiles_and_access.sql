-- ExceptionOps Robotics - Auth, perfiles y políticas de acceso.
-- Seguro para ejecutar en el proyecto existente: no elimina tablas ni datos operativos.
-- Ejecutar en Supabase > SQL Editor como propietario del proyecto.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'technician' check (role in ('admin','supervisor','technician')),
  is_active boolean not null default false,
  admin_approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists admin_approved_at timestamptz;
alter table public.profiles alter column is_active set default false;
update public.profiles set admin_approved_at = coalesce(admin_approved_at, created_at, now())
where is_active = true and admin_approved_at is null;

alter table public.profiles enable row level security;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, role, is_active, admin_approved_at)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'technician', false, null)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Cuentas Auth anteriores que no tengan perfil también quedan pendientes de aprobación.
insert into public.profiles (id, email, full_name, role, is_active)
select u.id, u.email, coalesce(u.raw_user_meta_data ->> 'full_name', ''), 'technician', false
from auth.users u
on conflict (id) do update set email = excluded.email
where public.profiles.email is null;

create or replace function public.current_exceptionops_role()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role from public.profiles p where p.id = (select auth.uid()) and p.is_active = true), 'inactive');
$$;

create or replace function public.is_exceptionops_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.current_exceptionops_role() = 'admin';
$$;

create or replace function public.has_exceptionops_role(allowed_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select public.current_exceptionops_role() = any(allowed_roles);
$$;

revoke all on function public.current_exceptionops_role() from public;
revoke all on function public.is_exceptionops_admin() from public;
revoke all on function public.has_exceptionops_role(text[]) from public;
grant execute on function public.current_exceptionops_role() to authenticated;
grant execute on function public.is_exceptionops_admin() to authenticated;
grant execute on function public.has_exceptionops_role(text[]) to authenticated;

-- Profiles: cada usuario ve su perfil; admin puede ver todos. Los cambios de rol pasan por RPC.
do $$
declare existing_policy text;
begin
  for existing_policy in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'profiles'
  loop
    execute format('drop policy %I on public.profiles', existing_policy);
  end loop;
end;
$$;
create policy profiles_select_own_or_admin on public.profiles for select to authenticated
using (id = (select auth.uid()) or public.is_exceptionops_admin());
create policy profiles_update_own_or_admin on public.profiles for update to authenticated
using (id = (select auth.uid()) or public.is_exceptionops_admin())
with check (id = (select auth.uid()) or public.is_exceptionops_admin());
revoke update on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, updated_at) on public.profiles to authenticated;
grant all on public.profiles to service_role;

create or replace function public.admin_update_profile_access(
  target_user_id uuid, new_role text, new_is_active boolean
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_exceptionops_admin() then
    raise exception 'Solo un administrador puede gestionar accesos.' using errcode = '42501';
  end if;
  if target_user_id = (select auth.uid()) then
    raise exception 'No puedes cambiar tu propio acceso desde esta operación.' using errcode = '42501';
  end if;
  if new_role is null or new_role not in ('admin','supervisor','technician') then
    raise exception 'Rol no válido.' using errcode = '22023';
  end if;
  if new_is_active is null then
    raise exception 'El estado de acceso es obligatorio.' using errcode = '22023';
  end if;
  update public.profiles set role = new_role, is_active = new_is_active, updated_at = now()
  where id = target_user_id and admin_approved_at is not null;
  if not found then raise exception 'Perfil aprobado no encontrado.' using errcode = 'P0002'; end if;
end;
$$;
revoke all on function public.admin_update_profile_access(uuid,text,boolean) from public;
grant execute on function public.admin_update_profile_access(uuid,text,boolean) to authenticated;

create or replace function public.admin_confirm_profile_access(
  target_user_id uuid, new_role text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_exceptionops_admin() then
    raise exception 'Solo un administrador puede confirmar usuarios.' using errcode = '42501';
  end if;
  if target_user_id = (select auth.uid()) then
    raise exception 'No puedes confirmar tu propia cuenta de administrador.' using errcode = '42501';
  end if;
  if new_role is null or new_role not in ('admin','supervisor','technician') then
    raise exception 'Rol no válido.' using errcode = '22023';
  end if;

  update auth.users
  set email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()
  where id = target_user_id and email is not null;
  if not found then raise exception 'Cuenta Auth o correo no encontrados.' using errcode = 'P0002'; end if;

  update public.profiles
  set role = new_role, is_active = true,
      admin_approved_at = coalesce(admin_approved_at, now()), updated_at = now()
  where id = target_user_id;
  if not found then raise exception 'Perfil no encontrado.' using errcode = 'P0002'; end if;
end;
$$;
revoke all on function public.admin_confirm_profile_access(uuid,text) from public;
grant execute on function public.admin_confirm_profile_access(uuid,text) to authenticated;

create or replace function public.admin_edit_profile_access(
  target_user_id uuid, new_role text, new_is_active boolean, new_full_name text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_exceptionops_admin() then
    raise exception 'Solo un administrador puede editar usuarios.' using errcode = '42501';
  end if;
  if target_user_id = (select auth.uid())
     and (new_role is distinct from 'admin' or new_is_active is distinct from true) then
    raise exception 'No puedes quitarte tu propio acceso de administrador.' using errcode = '42501';
  end if;
  if new_role is null or new_role not in ('admin','supervisor','technician') then
    raise exception 'Rol no válido.' using errcode = '22023';
  end if;
  if new_is_active is null then
    raise exception 'El estado de acceso es obligatorio.' using errcode = '22023';
  end if;
  if new_full_name is null or length(btrim(new_full_name)) < 2 or length(btrim(new_full_name)) > 120 then
    raise exception 'El nombre debe tener entre 2 y 120 caracteres.' using errcode = '22023';
  end if;

  update public.profiles
  set full_name = btrim(new_full_name), role = new_role, is_active = new_is_active, updated_at = now()
  where id = target_user_id and admin_approved_at is not null;
  if not found then raise exception 'Perfil confirmado no encontrado.' using errcode = 'P0002'; end if;
end;
$$;
revoke all on function public.admin_edit_profile_access(uuid,text,boolean,text) from public;
grant execute on function public.admin_edit_profile_access(uuid,text,boolean,text) to authenticated;

-- Activar RLS en todas las tablas operativas existentes.
alter table public.robots enable row level security;
alter table public.incidents enable row level security;
alter table public.alerts enable row level security;
alter table public.obstacles enable row level security;
alter table public.obstacle_categories enable row level security;
alter table public.robot_events enable row level security;
alter table public.incident_assignments enable row level security;
alter table public.incident_comments enable row level security;
alter table public.obstacle_status_history enable row level security;
alter table public.robot_status_history enable row level security;
alter table public.audit_logs enable row level security;
alter table public.system_settings enable row level security;
alter table public.user_sessions enable row level security;

-- Grants necesarios para que PostgREST pueda aplicar las políticas RLS.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.robots to authenticated;
grant select, insert, update, delete on public.incidents to authenticated;
grant select, insert, update, delete on public.alerts to authenticated;
grant select, insert, update, delete on public.obstacles to authenticated;
grant select, insert, update, delete on public.obstacle_categories to authenticated;
grant select on public.robot_events to authenticated;
grant select, insert, update, delete on public.incident_assignments to authenticated;
grant select, insert, update, delete on public.incident_comments to authenticated;
grant select, insert on public.obstacle_status_history to authenticated;
grant select, insert on public.robot_status_history to authenticated;
grant select, insert on public.audit_logs to authenticated;
grant usage, select on sequence public.audit_logs_id_seq to authenticated;
grant select, insert, update on public.system_settings to authenticated;
grant select on public.user_sessions to authenticated;

-- Policies recreadas de forma idempotente.
-- Elimina únicamente políticas con estos nombres de ExceptionOps para permitir re-ejecutar este script.
-- Las políticas previas del proyecto se conservan; revisa que no concedan permisos más amplios.
drop policy if exists robots_read on public.robots;
drop policy if exists robots_manage on public.robots;
drop policy if exists incidents_read on public.incidents;
drop policy if exists incidents_create on public.incidents;
drop policy if exists incidents_manage on public.incidents;
drop policy if exists incidents_delete on public.incidents;
drop policy if exists alerts_read on public.alerts;
drop policy if exists alerts_manage on public.alerts;
drop policy if exists obstacles_read on public.obstacles;
drop policy if exists obstacles_manage on public.obstacles;
drop policy if exists obstacle_categories_read on public.obstacle_categories;
drop policy if exists obstacle_categories_manage on public.obstacle_categories;
drop policy if exists robot_events_read on public.robot_events;
drop policy if exists assignments_read on public.incident_assignments;
drop policy if exists assignments_manage on public.incident_assignments;
drop policy if exists comments_read on public.incident_comments;
drop policy if exists comments_create on public.incident_comments;
drop policy if exists comments_update_own on public.incident_comments;
drop policy if exists comments_delete_own on public.incident_comments;
drop policy if exists obstacle_history_read on public.obstacle_status_history;
drop policy if exists obstacle_history_create on public.obstacle_status_history;
drop policy if exists robot_history_read on public.robot_status_history;
drop policy if exists robot_history_create on public.robot_status_history;
drop policy if exists audit_create on public.audit_logs;
drop policy if exists audit_read on public.audit_logs;
drop policy if exists settings_read on public.system_settings;
drop policy if exists settings_manage on public.system_settings;
drop policy if exists user_sessions_read_own on public.user_sessions;

-- Robots: lectura autenticada; escritura administrativa/operativa.
create policy robots_read on public.robots for select to authenticated using (public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy robots_manage on public.robots for all to authenticated
using (public.has_exceptionops_role(array['admin','supervisor']))
with check (public.has_exceptionops_role(array['admin','supervisor']));

-- Incidentes: técnicos pueden consultar y reportar; supervisores/admin gestionan el ciclo completo.
create policy incidents_read on public.incidents for select to authenticated using (public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy incidents_create on public.incidents for insert to authenticated with check (public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy incidents_manage on public.incidents for update to authenticated
using (public.has_exceptionops_role(array['admin','supervisor']))
with check (public.has_exceptionops_role(array['admin','supervisor']));
create policy incidents_delete on public.incidents for delete to authenticated using (public.has_exceptionops_role(array['admin','supervisor']));

-- Alertas: lectura general, reconocimiento/resolución por supervisión o administración.
create policy alerts_read on public.alerts for select to authenticated using (public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy alerts_manage on public.alerts for all to authenticated
using (public.has_exceptionops_role(array['admin','supervisor']))
with check (public.has_exceptionops_role(array['admin','supervisor']));

-- Obstáculos y categorías: técnicos consultan; supervisores/admin gestionan.
create policy obstacles_read on public.obstacles for select to authenticated using (public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy obstacles_manage on public.obstacles for all to authenticated
using (public.has_exceptionops_role(array['admin','supervisor']))
with check (public.has_exceptionops_role(array['admin','supervisor']));
create policy obstacle_categories_read on public.obstacle_categories for select to authenticated using (public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy obstacle_categories_manage on public.obstacle_categories for all to authenticated
using (public.has_exceptionops_role(array['admin','supervisor']))
with check (public.has_exceptionops_role(array['admin','supervisor']));

-- Eventos de robot: lectura desde el frontend. La ingestión física debe pasar por backend confiable.
create policy robot_events_read on public.robot_events for select to authenticated using (public.current_exceptionops_role() in ('admin','supervisor','technician'));

-- Asignaciones: visibles para usuarios autenticados; solo supervisión/admin puede asignar.
create policy assignments_read on public.incident_assignments for select to authenticated
using (public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy assignments_manage on public.incident_assignments for all to authenticated
using (public.has_exceptionops_role(array['admin','supervisor']))
with check (public.has_exceptionops_role(array['admin','supervisor']));

-- Comentarios: usuarios autenticados pueden leer y añadir comentarios identificándose a sí mismos.
create policy comments_read on public.incident_comments for select to authenticated
using (public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy comments_create on public.incident_comments for insert to authenticated
with check (author_user_id = (select auth.uid()) and public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy comments_update_own on public.incident_comments for update to authenticated
using (author_user_id = (select auth.uid()) or public.has_exceptionops_role(array['admin','supervisor']))
with check (author_user_id = (select auth.uid()) or public.has_exceptionops_role(array['admin','supervisor']));
create policy comments_delete_own on public.incident_comments for delete to authenticated
using (author_user_id = (select auth.uid()) or public.has_exceptionops_role(array['admin','supervisor']));

-- Historial: consulta para usuarios activos; escritura autenticada para acciones registradas desde la app.
create policy obstacle_history_read on public.obstacle_status_history for select to authenticated using (public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy obstacle_history_create on public.obstacle_status_history for insert to authenticated with check (public.current_exceptionops_role() in ('admin','supervisor'));
create policy robot_history_read on public.robot_status_history for select to authenticated using (public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy robot_history_create on public.robot_status_history for insert to authenticated with check (public.current_exceptionops_role() in ('admin','supervisor'));

-- Auditoría: cualquier usuario activo puede registrar acciones; solo admin/supervisor consulta.
create policy audit_create on public.audit_logs for insert to authenticated
with check (actor_user_id = (select auth.uid()) and public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy audit_read on public.audit_logs for select to authenticated
using (public.has_exceptionops_role(array['admin','supervisor']));

-- Parámetros: lectura autenticada, modificación administrativa/operativa.
create policy settings_read on public.system_settings for select to authenticated using (public.current_exceptionops_role() in ('admin','supervisor','technician'));
create policy settings_manage on public.system_settings for all to authenticated
using (public.has_exceptionops_role(array['admin','supervisor']))
with check (public.has_exceptionops_role(array['admin','supervisor']));

-- user_sessions no almacena el token en claro; lectura limitada al propietario.
create policy user_sessions_read_own on public.user_sessions for select to authenticated using (user_id = (select auth.uid()));

-- Importante: el primer administrador se asigna manualmente después de registrar y confirmar su cuenta.
-- Sustituye el correo y ejecuta esta sentencia como propietario desde SQL Editor:
-- update public.profiles set role='admin', is_active=true, updated_at=now()
-- where email='TU_CORREO';
