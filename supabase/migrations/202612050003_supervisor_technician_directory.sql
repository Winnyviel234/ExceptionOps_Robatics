-- Expose only active technician choices to active supervisors during assignment.
-- General profile RLS remains self/admin-only; this RPC is read-only and narrow.
begin;

create or replace function public.list_assignable_technicians()
returns table (id uuid, full_name text, email text, role text, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.full_name, p.email, p.role, p.is_active
  from public.profiles p
  where public.current_exceptionops_role() in ('admin', 'supervisor')
    and p.role = 'technician'
    and p.is_active = true
  order by coalesce(nullif(pg_catalog.btrim(p.full_name), ''), p.email, p.id::text);
$$;

revoke all on function public.list_assignable_technicians() from public, anon;
grant execute on function public.list_assignable_technicians() to authenticated;

notify pgrst, 'reload schema';
commit;
