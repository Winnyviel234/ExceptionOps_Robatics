-- Convierte las prioridades críticas propuestas por el cliente en candidatas.
-- Solo un administrador/supervisor activo puede confirmar y emitir la alerta.
begin;

-- Compatibilidad con clientes antiguos que todavía llaman la RPC de 13 parámetros.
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
  v_effective_priority text;
  v_review_status text;
  v_proposed_priority text;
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
  v_effective_priority := case when p_priority = 'Critical' then 'High' else p_priority end;
  v_review_status := case when p_priority = 'Critical' then 'Pending' else null end;
  v_proposed_priority := case when p_priority = 'Critical' then 'Critical' else null end;
  if p_priority = 'Critical' then
    v_analysis := left(v_analysis || ' Riesgo crítico propuesto por el escáner; pendiente de revisión de un administrador o supervisor.',1000);
  end if;
  v_title := left('Escáner · ' || v_classification || ' · ' || v_effective_priority, 240);
  v_event_severity := case v_effective_priority
    when 'Critical' then 'Critical'
    when 'High' then 'Warning'
    else 'Info'
  end;
  v_description := left(
    v_analysis || E'\nTipo: ' || p_object_type
      || E'\nDistancia aproximada: ' || round(p_distance_meters,2)::text || ' m (estimación monocular)'
      || E'\nConfianza visual: ' || round(p_confidence * 100)::text || '%'
      || E'\nNivel registrado: ' || v_effective_priority
      || case when p_priority = 'Critical' then E'\nRiesgo propuesto: Critical (pendiente de revisión)' else '' end
      || E'\nHora detectada: ' || p_detected_at::text
      || E'\nReporte de escáner: ' || p_incident_id::text,
    3000
  );

  insert into public.incidents (id,robot_id,title,description,evidence_path,priority,status,created_at,risk_review_status,risk_proposed_priority)
  values (p_incident_id,p_robot_id,v_title,v_description,p_evidence_path,v_effective_priority,'Active',p_detected_at,v_review_status,v_proposed_priority)
  on conflict (id) do nothing;

  insert into public.obstacles (id,robot_id,incident_id,classification,description,source,status,detected_at)
  values (p_obstacle_id,p_robot_id,p_incident_id,v_classification,v_description,'Scanner','Detected',p_detected_at)
  on conflict (id) do nothing;

  insert into public.robot_events (robot_id,incident_id,scanner_report_id,event_type,severity,description,occurred_at)
  values (p_robot_id,p_incident_id,p_scanner_event_key,'Scanner Detection',v_event_severity,v_title || ' · ' || p_distance_meters::text || ' m · Prioridad ' || v_effective_priority,p_detected_at)
  on conflict (scanner_report_id) where scanner_report_id is not null do nothing;

  -- No hay alerta crítica en este RPC: Critical se conserva solo como propuesta pendiente.
  return p_incident_id;
end;
$$;

create or replace function public.review_scanner_critical_incident(
  p_incident_id uuid,
  p_approved boolean
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_incident public.incidents%rowtype;
  v_alert_id uuid;
begin
  select p.role into v_role
  from public.profiles p
  where p.id = (select auth.uid()) and p.is_active = true;
  if v_role is null or v_role not in ('admin','supervisor') then
    raise insufficient_privilege using message = 'Solo un administrador o supervisor activo puede revisar riesgos críticos.';
  end if;
  if p_incident_id is null or p_approved is null then
    raise invalid_parameter_value using message = 'Falta el incidente o la decisión de revisión.';
  end if;

  select * into v_incident
  from public.incidents
  where id = p_incident_id
  for update;
  if not found then
    raise no_data_found using message = 'No se encontró el incidente.';
  end if;
  if v_incident.risk_review_status is distinct from 'Pending'
    or v_incident.risk_proposed_priority is distinct from 'Critical'
    or v_incident.priority <> 'High'
    or v_incident.title not like 'Escáner · %' then
    raise invalid_parameter_value using message = 'El incidente no tiene una propuesta crítica pendiente de revisión.';
  end if;

  if not p_approved then
    update public.incidents
      set risk_review_status = 'Rejected', risk_reviewed_by = (select auth.uid()), risk_reviewed_at = now()
      where id = p_incident_id;
    return p_incident_id;
  end if;

  update public.incidents
    set priority = 'Critical', risk_review_status = 'Confirmed',
        risk_reviewed_by = (select auth.uid()), risk_reviewed_at = now()
    where id = p_incident_id
    returning * into v_incident;

  if not exists (select 1 from public.alerts a where a.incident_id = p_incident_id and a.severity = 'Critical') then
    v_alert_id := gen_random_uuid();
    insert into public.alerts (id,robot_id,incident_id,severity,title,description,status,created_at)
    values (v_alert_id,v_incident.robot_id,p_incident_id,'Critical',
      left('Riesgo confirmado · ' || v_incident.title,240),
      left(coalesce(v_incident.description,'') || E'\nConfirmado por supervisor/admin: ' || (select auth.uid())::text,3000),
      'Active',now());
  end if;

  insert into public.robot_events (robot_id,incident_id,event_type,severity,description,occurred_at)
  values (v_incident.robot_id,p_incident_id,'Scanner Risk Review','Critical',
    'Riesgo crítico confirmado por administrador/supervisor · ' || v_incident.title,now());
  return p_incident_id;
end;
$$;

-- Cierra las rutas directas que permitían a un cliente crear una fila/alerta
-- crítica de escáner sin pasar por una revisión confirmada.
alter policy incidents_create on public.incidents
  with check (
    public.current_exceptionops_role() in ('admin','supervisor','technician')
    and not (incidents.title like 'Escáner · %' and incidents.priority = 'Critical')
  );

alter policy scanner_critical_alerts_create_linked_incident on public.alerts
  with check (
    public.current_exceptionops_role() in ('admin','supervisor')
    and alerts.severity = 'Critical'
    and alerts.incident_id is not null
    and exists (
      select 1 from public.incidents i
      where i.id = alerts.incident_id and i.robot_id = alerts.robot_id
        and i.priority = 'Critical'
        and i.risk_review_status = 'Confirmed'
        and i.risk_reviewed_by is not null
        and i.risk_reviewed_at is not null
        and i.title like 'Escáner · %'
    )
  );

alter policy scanner_robot_events_create_linked_incident on public.robot_events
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
          (i.priority = 'Critical' and robot_events.severity = 'Critical'
            and i.risk_review_status = 'Confirmed'
            and i.risk_reviewed_by is not null
            and i.risk_reviewed_at is not null
            and public.current_exceptionops_role() in ('admin','supervisor'))
          or (i.priority = 'High' and robot_events.severity = 'Warning')
          or (i.priority in ('Medium','Low') and robot_events.severity = 'Info')
        )
    )
  );

revoke all on function public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamptz,text) from public, anon;
grant execute on function public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamptz,text) to authenticated;
revoke all on function public.review_scanner_critical_incident(uuid,boolean) from public, anon;
grant execute on function public.review_scanner_critical_incident(uuid,boolean) to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='robot_events' and policyname='scanner_confirmed_risk_review_event_create') then
    create policy scanner_confirmed_risk_review_event_create on public.robot_events
      for insert to authenticated
      with check (
        public.current_exceptionops_role() in ('admin','supervisor')
        and robot_events.event_type = 'Scanner Risk Review'
        and robot_events.severity = 'Critical'
        and robot_events.incident_id is not null
        and exists (
          select 1 from public.incidents i
          where i.id = robot_events.incident_id and i.robot_id = robot_events.robot_id
            and i.priority = 'Critical' and i.risk_review_status = 'Confirmed'
        )
      );
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
