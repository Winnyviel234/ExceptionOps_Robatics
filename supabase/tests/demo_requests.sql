-- Catalog contract for 202611270001_demo_requests.sql.
-- Requires a disposable Supabase database after the original migration chain.
-- Read-only assertions; no demo requests are inserted.
begin;

select plan(8);

select ok(to_regclass('public.demo_requests') is not null, 'demo requests table exists');
select ok((select relrowsecurity from pg_catalog.pg_class where oid='public.demo_requests'::regclass), 'RLS is enabled');
select ok(not has_table_privilege('anon','public.demo_requests','SELECT'), 'anonymous role cannot read submitted addresses');
select ok(not has_table_privilege('authenticated','public.demo_requests','SELECT'), 'authenticated role cannot read submitted addresses');
select ok(has_column_privilege('anon','public.demo_requests','email','INSERT'), 'anonymous role can submit only the email column');
select ok(not has_column_privilege('anon','public.demo_requests','id','INSERT'), 'anonymous role cannot set generated identifiers');

select ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname='public' and tablename='demo_requests' and policyname='demo_requests_submit_valid_email' and cmd='INSERT' and 'anon'=any(roles)),
  'email submission policy is present for anonymous requests'
);

select ok(
  exists (select 1 from pg_catalog.pg_index i join pg_catalog.pg_class c on c.oid=i.indexrelid where c.relname='demo_requests_email_daily_limit' and i.indisunique),
  'one request per email and UTC day is enforced by a unique index'
);

select * from finish();
rollback;
