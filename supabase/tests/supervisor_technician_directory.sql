-- Read-only catalog checks for the narrow supervisor assignment directory.
-- Run only in an isolated local/QA Supabase database after
-- 202612050003_supervisor_technician_directory.sql is applied.
begin;

select plan(8);

select ok(
  to_regprocedure('public.list_assignable_technicians()') is not null,
  'assignable-technicians RPC exists'
);

select ok(
  has_function_privilege('authenticated', 'public.list_assignable_technicians()', 'EXECUTE'),
  'authenticated role can call the directory RPC'
);

select ok(
  not has_function_privilege('anon', 'public.list_assignable_technicians()', 'EXECUTE'),
  'anonymous role cannot call the directory RPC'
);

select ok(
  (select prosecdef from pg_catalog.pg_proc where oid = to_regprocedure('public.list_assignable_technicians()')),
  'directory RPC can read profiles through its restricted definer context'
);

select ok(
  coalesce((select array_to_string(proconfig, ',') from pg_catalog.pg_proc where oid = to_regprocedure('public.list_assignable_technicians()')), '')
    like '%search_path=""%',
  'directory RPC pins an empty search_path'
);

select ok(
  lower(pg_get_functiondef(to_regprocedure('public.list_assignable_technicians()')))
    like '%current_exceptionops_role() in (''admin'', ''supervisor'')%',
  'only admins and supervisors are accepted by the directory RPC'
);

select ok(
  lower(pg_get_functiondef(to_regprocedure('public.list_assignable_technicians()')))
    like '%p.role = ''technician''%'
    and lower(pg_get_functiondef(to_regprocedure('public.list_assignable_technicians()'))) like '%p.is_active = true%',
  'directory results are limited to active technicians'
);

select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'public.profiles'::regclass),
  'profiles RLS remains enabled'
);

select * from finish();
rollback;
