-- Catalog contract for 202612020002_incident_evidence.sql.
-- Requires the actual incidents table and Supabase Storage schema/service.
begin;

select plan(7);

select ok(
  exists (
    select 1 from pg_catalog.pg_attribute
    where attrelid='public.incidents'::regclass and attname='evidence_path'
      and attnum > 0 and not attisdropped
  ),
  'incident evidence_path column exists'
);

select ok(
  exists (select 1 from storage.buckets where id='incident-evidence' and public=false and file_size_limit=700000 and 'image/jpeg'=any(allowed_mime_types)),
  'evidence bucket is private, size-limited, and JPEG-only'
);

select ok((select relrowsecurity from pg_catalog.pg_class where oid='storage.objects'::regclass), 'Storage object RLS remains enabled');

select ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname='storage' and tablename='objects' and policyname='exceptionops_evidence_insert_own' and cmd='INSERT'),
  'evidence insert policy exists'
);

select ok(
  lower((select with_check from pg_catalog.pg_policies where schemaname='storage' and tablename='objects' and policyname='exceptionops_evidence_insert_own')) like '%storage.foldername(name)%'
  and lower((select with_check from pg_catalog.pg_policies where schemaname='storage' and tablename='objects' and policyname='exceptionops_evidence_insert_own')) like '%is_active = true%',
  'uploads are scoped to the active user folder'
);

select ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname='storage' and tablename='objects' and policyname='exceptionops_evidence_read_active' and cmd='SELECT'),
  'read policy is restricted to active authenticated profiles'
);

select ok(
  lower((select qual from pg_catalog.pg_policies where schemaname='storage' and tablename='objects' and policyname='exceptionops_evidence_read_active')) like '%is_active = true%',
  'inactive profiles cannot read evidence objects'
);

select * from finish();
rollback;
