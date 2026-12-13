-- Catalog contract for 202611290001_user_registration_access.sql.
-- Requires Supabase Auth and the original pre-migration operational schema.
begin;

select plan(10);

select ok(to_regclass('public.profiles') is not null, 'profiles table exists');
select ok((select relrowsecurity from pg_catalog.pg_class where oid='public.profiles'::regclass), 'profiles RLS is enabled');

select ok(
  exists (select 1 from pg_catalog.pg_trigger where tgrelid='auth.users'::regclass and tgname='on_auth_user_created' and not tgisinternal),
  'new Auth users trigger profile creation'
);

select ok(
  (select prosecdef from pg_catalog.pg_proc where oid='public.handle_new_user()'::regprocedure)
  and coalesce((select array_to_string(proconfig,',') from pg_catalog.pg_proc where oid='public.handle_new_user()'::regprocedure),'') like '%search_path=""%',
  'user trigger function is SECURITY DEFINER with an empty search_path'
);

select ok(to_regprocedure('public.current_exceptionops_role()') is not null, 'current role helper exists');
select ok(to_regprocedure('public.is_exceptionops_admin()') is not null, 'admin helper exists');
select ok(has_function_privilege('authenticated','public.current_exceptionops_role()','EXECUTE'), 'authenticated role can use the role helper');
select ok(not has_function_privilege('anon','public.is_exceptionops_admin()','EXECUTE'), 'anonymous role cannot use the admin helper');

select ok(
  not has_column_privilege('authenticated','public.profiles','role','UPDATE')
  and not has_column_privilege('authenticated','public.profiles','is_active','UPDATE'),
  'users cannot update their own role or active status directly'
);

select ok(has_column_privilege('authenticated','public.profiles','full_name','UPDATE'), 'users retain the permitted full-name update');

select * from finish();
rollback;
