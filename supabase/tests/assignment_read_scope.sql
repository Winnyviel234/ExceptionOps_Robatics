-- Read-only catalog checks for assignment privacy.
-- Run only in an isolated local/QA Supabase database after
-- 202612050004_assignment_read_scope.sql is applied.
begin;

select plan(8);

select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'public.incident_assignments'::regclass),
  'row-level security remains enabled on incident assignments'
);

select ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname='public' and tablename='incident_assignments' and policyname='assignments_read'),
  'scoped assignments read policy exists'
);

select ok(
  (select cmd = 'SELECT' and 'authenticated' = any(roles) from pg_catalog.pg_policies where schemaname='public' and tablename='incident_assignments' and policyname='assignments_read'),
  'read policy applies to authenticated SELECT only'
);

select ok(
  lower((select qual from pg_catalog.pg_policies where schemaname='public' and tablename='incident_assignments' and policyname='assignments_read'))
    like '%current_exceptionops_role()%'
    and lower((select qual from pg_catalog.pg_policies where schemaname='public' and tablename='incident_assignments' and policyname='assignments_read')) like '%admin%'
    and lower((select qual from pg_catalog.pg_policies where schemaname='public' and tablename='incident_assignments' and policyname='assignments_read')) like '%supervisor%',
  'admin and supervisor access is preserved'
);

select ok(
  lower((select qual from pg_catalog.pg_policies where schemaname='public' and tablename='incident_assignments' and policyname='assignments_read'))
    like '%current_exceptionops_role()%technician%assigned_to_user_id%auth.uid%',
  'only active technicians can read their own assignments'
);

select ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname='public' and tablename='incident_assignments' and policyname='assignments_manage' and cmd='ALL'),
  'existing manager write policy is preserved'
);

select ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname='public' and tablename='incident_assignments' and policyname='assignments_manage' and with_check is not null),
  'existing manager write check is preserved'
);

select ok(
  not exists (
    select 1 from pg_catalog.pg_policies p
    where p.schemaname='public' and p.tablename='incident_assignments'
      and p.cmd in ('SELECT','ALL')
      and ( 'authenticated' = any(p.roles) or 'anon' = any(p.roles) or 'public' = any(p.roles) )
      and p.policyname not in ('assignments_read','assignments_manage')
  ),
  'no additional permissive read policy widens assignment visibility'
);

select * from finish();
rollback;
