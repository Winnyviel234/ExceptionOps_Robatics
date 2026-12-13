-- Limit assignment visibility to the assigned technician and operational managers.
-- No assignment rows or write/manage permissions are changed.
begin;

alter table public.incident_assignments enable row level security;

drop policy if exists assignments_read on public.incident_assignments;
create policy assignments_read on public.incident_assignments
  for select to authenticated
  using (
    public.current_exceptionops_role() in ('admin', 'supervisor')
    or (
      public.current_exceptionops_role() = 'technician'
      and assigned_to_user_id = (select auth.uid())
    )
  );

notify pgrst, 'reload schema';
commit;
