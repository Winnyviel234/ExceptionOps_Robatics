-- Catalog contract for 202611290002_admin_user_actions.sql.
-- Requires profiles and the Supabase Auth schema from the actual project base.
begin;

select plan(8);

select ok(to_regprocedure('public.admin_update_profile_access(uuid,text,boolean)') is not null, 'legacy access update RPC exists');
select ok(to_regprocedure('public.admin_confirm_profile_access(uuid,text)') is not null, 'admin confirmation RPC exists');
select ok(to_regprocedure('public.admin_edit_profile_access(uuid,text,boolean,text)') is not null, 'admin edit RPC exists');

select ok(
  (select bool_and(prosecdef) from pg_catalog.pg_proc where oid in (
    'public.admin_update_profile_access(uuid,text,boolean)'::regprocedure,
    'public.admin_confirm_profile_access(uuid,text)'::regprocedure,
    'public.admin_edit_profile_access(uuid,text,boolean,text)'::regprocedure)),
  'all administrative RPCs run as SECURITY DEFINER'
);

select ok(
  (select bool_and(coalesce(array_to_string(proconfig,','),'') like '%search_path=""%') from pg_catalog.pg_proc where oid in (
    'public.admin_update_profile_access(uuid,text,boolean)'::regprocedure,
    'public.admin_confirm_profile_access(uuid,text)'::regprocedure,
    'public.admin_edit_profile_access(uuid,text,boolean,text)'::regprocedure)),
  'all administrative RPCs pin an empty search_path'
);

select ok(
  has_function_privilege('authenticated','public.admin_confirm_profile_access(uuid,text)','EXECUTE')
  and has_function_privilege('authenticated','public.admin_edit_profile_access(uuid,text,boolean,text)','EXECUTE'),
  'authenticated callers can reach the guarded admin RPCs'
);

select ok(
  not has_function_privilege('anon','public.admin_confirm_profile_access(uuid,text)','EXECUTE')
  and not has_function_privilege('anon','public.admin_edit_profile_access(uuid,text,boolean,text)','EXECUTE'),
  'anonymous callers cannot execute admin RPCs'
);

select ok(
  lower(pg_get_functiondef('public.admin_confirm_profile_access(uuid,text)'::regprocedure)) like '%target_user_id = (select auth.uid())%'
  and lower(pg_get_functiondef('public.admin_edit_profile_access(uuid,text,boolean,text)'::regprocedure)) like '%no puedes quitarte tu propio acceso%',
  'confirmation and edit RPCs prevent unsafe self-management'
);

select * from finish();
rollback;
