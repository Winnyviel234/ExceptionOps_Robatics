-- Actualización para reemplazar las llamadas Edge en Confirmar/Editar por RPC seguras.
-- Requiere haber aplicado 202611290001_user_registration_access.sql primero.
begin;

alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists admin_approved_at timestamptz;
alter table public.profiles alter column is_active set default false;
update public.profiles set admin_approved_at = coalesce(admin_approved_at, created_at, now())
where is_active = true and admin_approved_at is null;

-- Legacy RPC is retained for older clients, but cannot approve pending accounts
-- or let an admin accidentally revoke their own access.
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
  update public.profiles
  set role = new_role, is_active = new_is_active, updated_at = now()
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

notify pgrst, 'reload schema';

commit;
