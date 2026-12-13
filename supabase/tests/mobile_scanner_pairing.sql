-- Catalog contract for 202612020001_mobile_scanner_pairing.sql.
-- Requires profiles, robots, Supabase roles, and the actual project base schema.
begin;

select plan(10);

select ok(to_regclass('public.eo_mobile_scanner_pairings') is not null, 'pairing table exists');
select ok(to_regclass('public.eo_mobile_scanner_attempts') is not null, 'attempt rate-limit table exists');
select ok((select relrowsecurity from pg_catalog.pg_class where oid='public.eo_mobile_scanner_pairings'::regclass) and (select relrowsecurity from pg_catalog.pg_class where oid='public.eo_mobile_scanner_attempts'::regclass), 'RLS is enabled on both pairing tables');

select ok(
  not has_table_privilege('anon','public.eo_mobile_scanner_pairings','SELECT')
  and not has_table_privilege('authenticated','public.eo_mobile_scanner_pairings','SELECT')
  and not has_table_privilege('anon','public.eo_mobile_scanner_attempts','SELECT')
  and not has_table_privilege('authenticated','public.eo_mobile_scanner_attempts','SELECT'),
  'browser roles cannot read pairing tokens or rate-limit state'
);

select ok(
  has_table_privilege('service_role','public.eo_mobile_scanner_pairings','INSERT')
  and has_table_privilege('service_role','public.eo_mobile_scanner_attempts','INSERT'),
  'service role can persist pairing state'
);

select ok(to_regprocedure('public.exceptionops_issue_mobile_scanner_pairing(uuid,text,text,text,text)') is not null, 'pairing issue RPC exists');
select ok(to_regprocedure('public.exceptionops_claim_mobile_scanner_pairing(text,text,text)') is not null, 'pairing claim RPC exists');

select ok(
  (select bool_and(prosecdef and coalesce(array_to_string(proconfig,','),'') like '%search_path=""%') from pg_catalog.pg_proc where oid in (
    'public.exceptionops_issue_mobile_scanner_pairing(uuid,text,text,text,text)'::regprocedure,
    'public.exceptionops_claim_mobile_scanner_pairing(text,text,text)'::regprocedure)),
  'pairing RPCs use SECURITY DEFINER with an empty search_path'
);

select ok(
  has_function_privilege('service_role','public.exceptionops_issue_mobile_scanner_pairing(uuid,text,text,text,text)','EXECUTE')
  and has_function_privilege('service_role','public.exceptionops_claim_mobile_scanner_pairing(text,text,text)','EXECUTE'),
  'only trusted backend service role is granted pairing RPC access'
);

select ok(
  not has_function_privilege('anon','public.exceptionops_claim_mobile_scanner_pairing(text,text,text)','EXECUTE')
  and not has_function_privilege('authenticated','public.exceptionops_claim_mobile_scanner_pairing(text,text,text)','EXECUTE'),
  'browser roles cannot call the pairing claim RPC directly'
);

select * from finish();
rollback;
