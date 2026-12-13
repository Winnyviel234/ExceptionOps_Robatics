-- pgTAP coverage for 202612010001_profile_admin_integrity.sql.
-- Run only on a disposable database with the real pre-migration schema.
-- The fixed .invalid user and every attempted change are rolled back.
begin;

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000011', 'authenticated', 'authenticated',
  'exceptionops-admin-integrity-test@example.invalid', '', now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"full_name":"SQL Integrity Test"}'::jsonb, now(), now()
);

update public.profiles
set role='admin', is_active=true, admin_approved_at=now()
where id='00000000-0000-4000-8000-000000000011';

select plan(6);

select ok(
  exists (select 1 from public.profiles where id='00000000-0000-4000-8000-000000000011' and role='admin' and is_active),
  'transaction-local fixture is an active administrator'
);

select throws_ok(
  $$update public.profiles set role='technician'
    where role='admin' and is_active=true$$,
  '23514', null,
  'the last active admin cannot be demoted'
);

select throws_ok(
  $$delete from public.profiles where role='admin' and is_active=true$$,
  '23514', null,
  'the last active admin cannot be deleted'
);

select is(
  (select count(*) from pg_catalog.pg_constraint c
   join pg_catalog.pg_class child on child.oid=c.conrelid
   join pg_catalog.pg_namespace ns on ns.oid=child.relnamespace
   where ns.nspname='public' and c.contype='f' and c.confrelid='public.profiles'::regclass
     and ((child.relname='audit_logs' and pg_catalog.pg_get_constraintdef(c.oid) like '%(actor_user_id)%')
       or (child.relname='incident_assignments' and (pg_catalog.pg_get_constraintdef(c.oid) like '%(assigned_by_user_id)%' or pg_catalog.pg_get_constraintdef(c.oid) like '%(assigned_to_user_id)%'))
       or (child.relname='incident_comments' and pg_catalog.pg_get_constraintdef(c.oid) like '%(author_user_id)%')
       or (child.relname='obstacle_status_history' and pg_catalog.pg_get_constraintdef(c.oid) like '%(changed_by_user_id)%')
       or (child.relname='robot_status_history' and pg_catalog.pg_get_constraintdef(c.oid) like '%(changed_by_user_id)%')
       or (child.relname='system_settings' and pg_catalog.pg_get_constraintdef(c.oid) like '%(updated_by_user_id)%')
       or (child.relname='user_sessions' and pg_catalog.pg_get_constraintdef(c.oid) like '%(user_id)%'))),
  8::bigint,
  'all eight identity foreign keys target profiles'
);

select is(
  (select count(*) from pg_catalog.pg_constraint c
   join pg_catalog.pg_class child on child.oid=c.conrelid
   join pg_catalog.pg_namespace ns on ns.oid=child.relnamespace
   where ns.nspname='public' and c.contype='f' and c.confrelid='public.profiles'::regclass
     and c.conname in (
       'fk_audit_logs_actor_user_id_profiles',
       'fk_incident_assignments_assigned_by_user_id_profiles',
       'fk_incident_assignments_assigned_to_user_id_profiles',
       'fk_incident_comments_author_user_id_profiles',
       'fk_obstacle_status_history_changed_by_user_id_profiles',
       'fk_robot_status_history_changed_by_user_id_profiles',
       'fk_system_settings_updated_by_user_id_profiles',
       'fk_user_sessions_user_id_profiles'
     ) and c.confdeltype <> 'n'),
  0::bigint,
  'all eight identity foreign keys preserve history with ON DELETE SET NULL'
);

select is(
  (select
    (select count(*) from public.audit_logs where actor_user_id is not null and actor_user_id_snapshot is distinct from actor_user_id)
    + (select count(*) from public.incident_assignments where assigned_by_user_id is not null and assigned_by_user_id_snapshot is distinct from assigned_by_user_id)
    + (select count(*) from public.incident_assignments where assigned_to_user_id is not null and assigned_to_user_id_snapshot is distinct from assigned_to_user_id)
    + (select count(*) from public.incident_comments where author_user_id is not null and author_user_id_snapshot is distinct from author_user_id)
    + (select count(*) from public.obstacle_status_history where changed_by_user_id is not null and changed_by_user_id_snapshot is distinct from changed_by_user_id)
    + (select count(*) from public.robot_status_history where changed_by_user_id is not null and changed_by_user_id_snapshot is distinct from changed_by_user_id)
    + (select count(*) from public.system_settings where updated_by_user_id is not null and updated_by_user_id_snapshot is distinct from updated_by_user_id)
    + (select count(*) from public.user_sessions where user_id is not null and user_id_snapshot is distinct from user_id)),
  0::bigint,
  'current identity references agree with their historical snapshots'
);

select * from finish();
rollback;
