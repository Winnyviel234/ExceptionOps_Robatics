-- Guarda cada reporte del escáner como un conjunto transaccional y enlazado:
-- incidente, obstáculo, evento y alerta únicamente cuando el nivel sea crítico.
-- Es aditiva e idempotente: no borra ni reescribe registros históricos.
begin;

alter table public.alerts
  add column if not exists incident_id uuid;

alter table public.robot_events
  add column if not exists incident_id uuid;

alter table public.robot_events
  add column if not exists scanner_report_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.alerts'::regclass
      and conname = 'alerts_incident_id_scanner_fk'
  ) then
    alter table public.alerts
      add constraint alerts_incident_id_scanner_fk
      foreign key (incident_id) references public.incidents(id)
      on delete restrict not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.robot_events'::regclass
      and conname = 'robot_events_incident_id_scanner_fk'
  ) then
    alter table public.robot_events
      add constraint robot_events_incident_id_scanner_fk
      foreign key (incident_id) references public.incidents(id)
      on delete restrict not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.obstacles'::regclass
      and conname = 'obstacles_incident_id_scanner_fk'
  ) then
    alter table public.obstacles
      add constraint obstacles_incident_id_scanner_fk
      foreign key (incident_id) references public.incidents(id)
      on delete restrict not valid;
  end if;
end;
$$;

create index if not exists alerts_incident_id_scanner_idx on public.alerts(incident_id);
create index if not exists robot_events_incident_id_scanner_idx on public.robot_events(incident_id);
create unique index if not exists robot_events_scanner_report_id_uidx on public.robot_events(scanner_report_id) where scanner_report_id is not null;
create index if not exists obstacles_incident_id_scanner_idx on public.obstacles(incident_id);

grant insert on public.robot_events to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='obstacles' and policyname='scanner_obstacles_create_linked_incident') then
    create policy scanner_obstacles_create_linked_incident on public.obstacles
      for insert to authenticated
      with check (
        public.current_exceptionops_role() in ('admin','supervisor','technician')
        and obstacles.source = 'Scanner'
        and obstacles.incident_id is not null
        and exists (
          select 1 from public.incidents i
          where i.id = obstacles.incident_id and i.robot_id = obstacles.robot_id
            and i.title like 'Escáner · %'
        )
      );
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='robot_events' and policyname='scanner_robot_events_create_linked_incident') then
    create policy scanner_robot_events_create_linked_incident on public.robot_events
      for insert to authenticated
      with check (
        public.current_exceptionops_role() in ('admin','supervisor','technician')
        and robot_events.event_type = 'Scanner Detection'
        and robot_events.incident_id is not null
        and robot_events.scanner_report_id is not null
        and exists (
          select 1 from public.incidents i
          where i.id = robot_events.incident_id and i.robot_id = robot_events.robot_id
            and i.title like 'Escáner · %'
            and (
              (i.priority = 'Critical' and robot_events.severity = 'Critical')
              or (i.priority = 'High' and robot_events.severity = 'Warning')
              or (i.priority in ('Medium','Low') and robot_events.severity = 'Info')
            )
        )
      );
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='alerts' and policyname='scanner_critical_alerts_create_linked_incident') then
    create policy scanner_critical_alerts_create_linked_incident on public.alerts
      for insert to authenticated
      with check (
        public.current_exceptionops_role() in ('admin','supervisor','technician')
        and alerts.severity = 'Critical'
        and alerts.incident_id is not null
        and exists (
          select 1 from public.incidents i
          where i.id = alerts.incident_id and i.robot_id = alerts.robot_id
            and i.priority = 'Critical'
            and i.title like 'Escáner · %'
        )
      );
  end if;

  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='exceptionops_evidence_update_own') then
    create policy exceptionops_evidence_update_own on storage.objects
      for update to authenticated
      using (
        bucket_id = 'incident-evidence'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active=true)
      )
      with check (
        bucket_id = 'incident-evidence'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active=true)
      );
  end if;

end;
$$;

create or replace function public.record_scanner_report_bundle(
  p_incident_id uuid,
  p_obstacle_id uuid,
  p_scanner_event_key uuid,
  p_alert_id uuid,
  p_robot_id text,
  p_object_type text,
  p_classification text,
  p_analysis text,
  p_distance_meters numeric,
  p_confidence numeric,
  p_priority text,
  p_detected_at timestamptz,
  p_evidence_path text default null
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_title text;
  v_description text;
  v_classification text;
  v_analysis text;
  v_event_severity text;
begin
  select p.role into v_role
  from public.profiles p
  where p.id = (select auth.uid()) and p.is_active = true;

  if v_role is null or v_role not in ('admin','supervisor','technician') then
    raise insufficient_privilege using message = 'Se requiere una cuenta activa para registrar detecciones.';
  end if;
  if p_incident_id is null or p_obstacle_id is null or p_scanner_event_key is null or p_alert_id is null then
    raise invalid_parameter_value using message = 'Faltan identificadores del reporte del escáner.';
  end if;
  if p_object_type is null or p_object_type not in ('Persona','Objeto') then
    raise invalid_parameter_value using message = 'El escáner solo puede reportar personas u objetos.';
  end if;
  if p_priority is null or p_priority not in ('Critical','High','Medium','Low') then
    raise invalid_parameter_value using message = 'La prioridad del reporte no es válida.';
  end if;
  if p_distance_meters is null or p_distance_meters < 0 or p_distance_meters > 1000
    or p_confidence is null or p_confidence < 0 or p_confidence > 1 then
    raise invalid_parameter_value using message = 'La distancia o confianza del reporte no es válida.';
  end if;
  if p_detected_at is null or p_detected_at > now() + interval '5 minutes'
    or p_detected_at < now() - interval '30 days' then
    raise invalid_parameter_value using message = 'La hora del reporte no es válida.';
  end if;
  if not exists (select 1 from public.robots r where r.id = p_robot_id and r.is_active = true) then
    raise foreign_key_violation using message = 'El robot no existe o está inactivo.';
  end if;
  if p_evidence_path is not null and p_evidence_path not like auth.uid()::text || '/scanner/%' then
    raise insufficient_privilege using message = 'La evidencia debe pertenecer a la sesión actual.';
  end if;

  v_classification := left(coalesce(nullif(btrim(p_classification),''),p_object_type),120);
  v_analysis := left(coalesce(nullif(btrim(p_analysis),''),'Evaluación visual preliminar del escáner.'),1000);
  v_title := left('Escáner · ' || v_classification || ' · ' || p_priority, 240);
  v_event_severity := case p_priority
    when 'Critical' then 'Critical'
    when 'High' then 'Warning'
    else 'Info'
  end;
  v_description := left(
    v_analysis || E'\nTipo: ' || p_object_type
      || E'\nDistancia aproximada: ' || round(p_distance_meters,2)::text || ' m (estimación monocular)'
      || E'\nConfianza visual: ' || round(p_confidence * 100)::text || '%'
      || E'\nNivel: ' || p_priority
      || E'\nHora detectada: ' || p_detected_at::text
      || E'\nReporte de escáner: ' || p_incident_id::text,
    3000
  );

  insert into public.incidents (id,robot_id,title,description,evidence_path,priority,status,created_at)
  values (p_incident_id,p_robot_id,v_title,v_description,p_evidence_path,p_priority,'Active',p_detected_at)
  on conflict (id) do nothing;

  insert into public.obstacles (id,robot_id,incident_id,classification,description,source,status,detected_at)
  values (p_obstacle_id,p_robot_id,p_incident_id,v_classification,v_description,'Scanner','Detected',p_detected_at)
  on conflict (id) do nothing;

  insert into public.robot_events (robot_id,incident_id,scanner_report_id,event_type,severity,description,occurred_at)
  values (p_robot_id,p_incident_id,p_scanner_event_key,'Scanner Detection',v_event_severity,v_title || ' · ' || p_distance_meters::text || ' m · Prioridad ' || p_priority,p_detected_at)
  on conflict (scanner_report_id) where scanner_report_id is not null do nothing;

  if p_priority = 'Critical' then
    insert into public.alerts (id,robot_id,incident_id,severity,title,description,status,created_at)
    values (p_alert_id,p_robot_id,p_incident_id,'Critical',v_title,v_description,'Active',p_detected_at)
    on conflict (id) do nothing;
  end if;

  return p_incident_id;
end;
$$;

revoke all on function public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamptz,text) from public, anon;
grant execute on function public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamptz,text) to authenticated;

notify pgrst, 'reload schema';
commit;
