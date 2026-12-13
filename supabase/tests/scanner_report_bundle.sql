-- Catalog contract for 202612030001_scanner_report_bundle.sql.
-- Requires the actual incidents, obstacles, alerts, events and Storage schema.
begin;

select plan(10);

select ok(to_regprocedure('public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamp with time zone,text)') is not null, 'scanner report bundle RPC exists');

select ok(
  (select count(*)=3 from pg_catalog.pg_constraint where conname in (
    'alerts_incident_id_scanner_fk','robot_events_incident_id_scanner_fk','obstacles_incident_id_scanner_fk')),
  'alert, event, and obstacle links to incidents are constrained'
);

select ok(
  (select count(*)=3 from pg_catalog.pg_constraint where conname in (
    'alerts_incident_id_scanner_fk','robot_events_incident_id_scanner_fk','obstacles_incident_id_scanner_fk') and confdeltype='r'),
  'linked incidents cannot be deleted while scanner records refer to them'
);

select ok(
  exists (select 1 from pg_catalog.pg_index i join pg_catalog.pg_class c on c.oid=i.indexrelid where c.relname='robot_events_scanner_report_id_uidx' and i.indisunique and i.indpred is not null),
  'scanner event report identifier is uniquely indexed'
);

select ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname='public' and tablename='obstacles' and policyname='scanner_obstacles_create_linked_incident' and cmd='INSERT'),
  'scanner obstacle policy requires a linked incident'
);

select ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname='public' and tablename='robot_events' and policyname='scanner_robot_events_create_linked_incident' and cmd='INSERT'),
  'scanner event policy requires a linked incident and report id'
);

select ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname='public' and tablename='alerts' and policyname='scanner_critical_alerts_create_linked_incident' and cmd='INSERT'),
  'critical scanner alerts require a linked incident'
);

select ok(
  lower(pg_get_functiondef('public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamp with time zone,text)'::regprocedure)) like '%insert into public.incidents%'
  and lower(pg_get_functiondef('public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamp with time zone,text)'::regprocedure)) like '%insert into public.obstacles%'
  and lower(pg_get_functiondef('public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamp with time zone,text)'::regprocedure)) like '%insert into public.robot_events%',
  'bundle RPC persists incident, obstacle, and event together'
);

select ok(
  has_function_privilege('authenticated','public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamp with time zone,text)','EXECUTE')
  and not has_function_privilege('anon','public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamp with time zone,text)','EXECUTE'),
  'only authenticated callers can execute the report RPC'
);

select ok(
  exists (select 1 from pg_catalog.pg_class c where c.oid='public.incidents'::regclass and c.relrowsecurity),
  'incident RLS remains enabled for linked writes'
);

select * from finish();
rollback;
