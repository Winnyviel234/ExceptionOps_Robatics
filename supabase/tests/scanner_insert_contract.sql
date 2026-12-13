-- Catalog checks for 202612090001_scanner_insert_contract.sql.
-- Requires the real operational public schema and the Supabase local roles.
begin;

select plan(4);

select ok(
  exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid='public.obstacles'::regclass and conname='ck_obstacles_source'
      and pg_get_constraintdef(oid) like '%Scanner%'
  ),
  'obstacles source check accepts scanner reports'
);

select ok(
  exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid='public.obstacles'::regclass and conname='ck_obstacles_status'
      and pg_get_constraintdef(oid) like '%Detected%'
  ),
  'obstacles status check accepts scanner reports'
);

select ok(
  (select column_default is not null from information_schema.columns
   where table_schema='public' and table_name='robot_events' and column_name='event_id'),
  'robot event IDs have a default'
);

select ok(
  (select column_default is not null from information_schema.columns
   where table_schema='public' and table_name='robot_events' and column_name='metadata'),
  'robot event metadata has a default'
);

select * from finish();
rollback;
