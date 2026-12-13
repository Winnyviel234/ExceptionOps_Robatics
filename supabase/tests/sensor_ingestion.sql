-- Catalog contract for 202611230001_sensor_ingestion.sql.
-- Requires a disposable Supabase database after the original migration chain.
-- Read-only assertions; no sensor rows are inserted.
begin;

select plan(10);

select ok(to_regclass('public.eo_sensor_measurements') is not null, 'raw sensor measurements table exists');
select ok(to_regclass('public.eo_obstacle_detections') is not null, 'obstacle candidates table exists');

select ok(
  (select relrowsecurity from pg_catalog.pg_class where oid='public.eo_sensor_measurements'::regclass)
  and (select relrowsecurity from pg_catalog.pg_class where oid='public.eo_obstacle_detections'::regclass),
  'RLS is enabled on both sensor tables'
);

select ok(
  not has_table_privilege('anon','public.eo_sensor_measurements','SELECT')
  and not has_table_privilege('anon','public.eo_obstacle_detections','SELECT'),
  'anonymous role cannot read sensor data'
);

select ok(
  not has_table_privilege('authenticated','public.eo_sensor_measurements','INSERT')
  and not has_table_privilege('authenticated','public.eo_obstacle_detections','INSERT'),
  'authenticated browser role cannot insert sensor data'
);

select ok(
  has_table_privilege('service_role','public.eo_sensor_measurements','INSERT')
  and has_table_privilege('service_role','public.eo_obstacle_detections','INSERT'),
  'service_role can persist sensor data through the trusted backend'
);

select ok(
  exists (select 1 from pg_catalog.pg_constraint where conrelid='public.eo_sensor_measurements'::regclass and contype='u' and pg_catalog.pg_get_constraintdef(oid) like '%event_key%'),
  'sensor event key is unique for idempotent ingestion'
);

select ok(
  exists (select 1 from pg_catalog.pg_constraint where conrelid='public.eo_obstacle_detections'::regclass and contype='f' and confrelid='public.eo_sensor_measurements'::regclass and confdeltype='r'),
  'obstacle candidate retains its source measurement'
);

select ok(
  (select count(*)=4 from pg_catalog.pg_indexes where schemaname='public' and indexname in (
    'eo_sensor_measurements_robot_time_idx','eo_sensor_measurements_sensor_time_idx',
    'eo_obstacle_detections_robot_time_idx','eo_obstacle_detections_status_time_idx')),
  'time/status indexes exist for both tables'
);

select ok(
  exists (select 1 from pg_catalog.pg_constraint where conrelid='public.eo_obstacle_detections'::regclass and contype='c' and pg_catalog.pg_get_constraintdef(oid) like '%distance_cm <= threshold_cm%'),
  'candidate distance cannot exceed its configured threshold'
);

select * from finish();
rollback;
