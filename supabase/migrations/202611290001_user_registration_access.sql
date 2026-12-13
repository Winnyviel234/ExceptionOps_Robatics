-- Perfiles de Supabase Auth, aprobación explícita y administración de permisos.
-- Aplicar desde Supabase SQL Editor como propietario del proyecto.
begin;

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
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, role, is_active, admin_approved_at)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'technician', false, null)
  on conflict (id) do update set email = excluded.email
    where public.profiles.email is null;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Recupera usuarios existentes que no hayan recibido su perfil.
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

revoke all on function public.current_exceptionops_role() from public;
revoke all on function public.is_exceptionops_admin() from public;
grant execute on function public.current_exceptionops_role() to authenticated;
grant execute on function public.is_exceptionops_admin() to authenticated;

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
grant usage on schema public to authenticated;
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
  if new_role is null or new_role not in ('admin', 'supervisor', 'technician') then
    raise exception 'Rol no válido.' using errcode = '22023';
  end if;
  if new_is_active is null then
    raise exception 'El estado de acceso es obligatorio.' using errcode = '22023';
  end if;
  update public.profiles
  set role = new_role, is_active = new_is_active, updated_at = now()
  where id = target_user_id and admin_approved_at is not null;
  if not found then raise exception 'Perfil aprobado no encontrado.' using errcode = 'P0002'; end if;
end;
$$;

revoke all on function public.admin_update_profile_access(uuid, text, boolean) from public;
grant execute on function public.admin_update_profile_access(uuid, text, boolean) to authenticated;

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

commit;
