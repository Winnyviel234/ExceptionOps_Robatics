-- Evidencia fotográfica privada para incidentes enviados por el escáner.
-- Aditiva: conserva los incidentes y los archivos ya existentes.
begin;

alter table public.incidents
  add column if not exists evidence_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('incident-evidence', 'incident-evidence', false, 700000, array['image/jpeg'])
on conflict (id) do nothing;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='exceptionops_evidence_insert_own') then
    create policy exceptionops_evidence_insert_own on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'incident-evidence'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active=true)
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='exceptionops_evidence_read_active') then
    create policy exceptionops_evidence_read_active on storage.objects
      for select to authenticated
      using (
        bucket_id = 'incident-evidence'
        and exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active=true)
      );
  end if;
end;
$$;

comment on column public.incidents.evidence_path is
  'Ruta relativa a evidencia privada en el bucket incident-evidence; generar URL firmada solo al abrir el incidente.';

notify pgrst, 'reload schema';

commit;
