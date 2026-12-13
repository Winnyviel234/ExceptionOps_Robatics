-- Read-only catalog checks for the scanner's human-reviewed critical flow.
-- Run only in an isolated local/QA Supabase database after migrations
-- 202612050001_scanner_detection_metadata.sql and
-- 202612050002_scanner_critical_review.sql are applied.
begin;

select plan(12);

select ok(
  to_regprocedure('public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamp with time zone,text,jsonb)') is not null,
  'metadata-aware scanner RPC exists'
);

select ok(
  to_regprocedure('public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamp with time zone,text)') is not null,
  'legacy scanner RPC remains available'
);

select ok(
  to_regprocedure('public.review_scanner_critical_incident(uuid,boolean)') is not null,
  'critical-review RPC exists'
);

select ok(
  has_function_privilege('authenticated', 'public.review_scanner_critical_incident(uuid,boolean)', 'EXECUTE'),
  'authenticated role can call the review RPC'
);

select ok(
  not has_function_privilege('anon', 'public.review_scanner_critical_incident(uuid,boolean)', 'EXECUTE'),
  'anonymous role cannot call the review RPC'
);

select ok(
  not (select prosecdef from pg_catalog.pg_proc where oid = to_regprocedure('public.review_scanner_critical_incident(uuid,boolean)')),
  'review RPC runs as invoker and therefore observes caller RLS'
);

select ok(
  lower(pg_get_functiondef(to_regprocedure('public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamp with time zone,text,jsonb)')))
    like '%v_effective_priority := case when p_priority = ''critical'' then ''high'' else p_priority end%',
  'critical proposal is stored at High priority'
);

select ok(
  lower(pg_get_functiondef(to_regprocedure('public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamp with time zone,text,jsonb)')))
    like '%v_review_status := case when p_priority = ''critical'' then ''pending'' else null end%',
  'critical proposal is recorded as pending review'
);

select ok(
  lower(pg_get_functiondef(to_regprocedure('public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamp with time zone,text,jsonb)')))
    not like '%insert into public.alerts%',
  'scanner report RPC does not create alerts directly'
);

select ok(
  lower(pg_get_functiondef(to_regprocedure('public.review_scanner_critical_incident(uuid,boolean)')))
    like '%v_role not in (''admin'',''supervisor'')%'
    and lower(pg_get_functiondef(to_regprocedure('public.review_scanner_critical_incident(uuid,boolean)'))) like '%for update%',
  'review requires an authorized role and locks the incident row'
);

select ok(
  lower(pg_get_functiondef(to_regprocedure('public.review_scanner_critical_incident(uuid,boolean)')))
    like '%priority = ''critical'', risk_review_status = ''confirmed''%'
    and position('insert into public.alerts' in lower(pg_get_functiondef(to_regprocedure('public.review_scanner_critical_incident(uuid,boolean)'))))
      > position('if not p_approved then' in lower(pg_get_functiondef(to_regprocedure('public.review_scanner_critical_incident(uuid,boolean)')))),
  'critical alert is emitted only after the approval branch'
);

select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid = 'public.incidents'::regclass)
    and exists (
      select 1 from pg_catalog.pg_policies
      where schemaname = 'public' and tablename = 'incidents' and policyname = 'incidents_create'
        and lower(coalesce(with_check,'')) ~ 'not.*title.*escáner.*priority.*critical'
    ),
  'RLS remains enabled and direct critical scanner inserts are blocked'
);

select * from finish();
rollback;
