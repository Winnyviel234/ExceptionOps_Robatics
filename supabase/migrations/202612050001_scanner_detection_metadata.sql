-- Almacena metadatos verificables de nuevas detecciones del escáner.
-- La columna nullable conserva todas las filas históricas y la RPC de 13 argumentos.
begin;

alter table public.incidents
  add column if not exists detection_metadata jsonb;

alter table public.incidents
  add column if not exists risk_review_status text,
  add column if not exists risk_proposed_priority text,
  add column if not exists risk_reviewed_by uuid,
  add column if not exists risk_reviewed_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.incidents'::regclass and conname='incidents_scanner_risk_review_status_check') then
    alter table public.incidents add constraint incidents_scanner_risk_review_status_check
      check (risk_review_status is null or risk_review_status in ('Pending','Confirmed','Rejected')) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.incidents'::regclass and conname='incidents_scanner_risk_proposed_priority_check') then
    alter table public.incidents add constraint incidents_scanner_risk_proposed_priority_check
      check (risk_proposed_priority is null or risk_proposed_priority = 'Critical') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.incidents'::regclass and conname='incidents_scanner_risk_reviewed_by_fk') then
    alter table public.incidents add constraint incidents_scanner_risk_reviewed_by_fk
      foreign key (risk_reviewed_by) references public.profiles(id) on delete set null not valid;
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
  p_evidence_path text,
  p_detection_metadata jsonb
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
  v_box jsonb;
  v_frame jsonb;
  v_distance jsonb;
  v_metadata_detected_at timestamptz;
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

  if jsonb_typeof(p_detection_metadata) is distinct from 'object'
    or jsonb_typeof(p_detection_metadata->'bbox') is distinct from 'object'
    or jsonb_typeof(p_detection_metadata->'frame') is distinct from 'object'
    or jsonb_typeof(p_detection_metadata->'distance') is distinct from 'object' then
    raise invalid_parameter_value using message = 'Faltan metadatos estructurados de la detección.';
  end if;
  v_box := p_detection_metadata->'bbox';
  v_frame := p_detection_metadata->'frame';
  v_distance := p_detection_metadata->'distance';
  begin
    v_metadata_detected_at := (p_detection_metadata->>'detectedAt')::timestamptz;
  exception when others then
    raise invalid_parameter_value using message = 'La fecha de detección no es válida.';
  end;
  if coalesce(p_detection_metadata->>'detectionId','') = ''
    or length(p_detection_metadata->>'detectionId') > 128
    or coalesce(btrim(p_detection_metadata->>'classLabel'),'') = ''
    or length(p_detection_metadata->>'classLabel') > 80
    or p_detection_metadata->>'visualCategory' is distinct from p_object_type
    or jsonb_typeof(p_detection_metadata->'confidence') is distinct from 'number'
    or (p_detection_metadata->>'confidence')::numeric < 0 or (p_detection_metadata->>'confidence')::numeric > 1
    or abs((p_detection_metadata->>'confidence')::numeric - p_confidence) > 0.01
    or jsonb_typeof(v_frame->'width') is distinct from 'number'
    or jsonb_typeof(v_frame->'height') is distinct from 'number'
    or (v_frame->>'width')::numeric < 1 or (v_frame->>'width')::numeric > 16384
    or (v_frame->>'height')::numeric < 1 or (v_frame->>'height')::numeric > 16384
    or trunc((v_frame->>'width')::numeric) <> (v_frame->>'width')::numeric
    or trunc((v_frame->>'height')::numeric) <> (v_frame->>'height')::numeric
    or jsonb_typeof(v_box->'x') is distinct from 'number'
    or jsonb_typeof(v_box->'y') is distinct from 'number'
    or jsonb_typeof(v_box->'width') is distinct from 'number'
    or jsonb_typeof(v_box->'height') is distinct from 'number'
    or (v_box->>'x')::numeric < 0 or (v_box->>'y')::numeric < 0
    or (v_box->>'width')::numeric <= 0 or (v_box->>'height')::numeric <= 0
    or (v_box->>'x')::numeric + (v_box->>'width')::numeric > 1.00001
    or (v_box->>'y')::numeric + (v_box->>'height')::numeric > 1.00001
    or v_distance->>'isEstimate' is distinct from 'true'
    or jsonb_typeof(v_distance->'estimatedMeters') is distinct from 'number'
    or (v_distance->>'estimatedMeters')::numeric < 0 or (v_distance->>'estimatedMeters')::numeric > 1000
    or abs((v_distance->>'estimatedMeters')::numeric - p_distance_meters) > 0.05
    or coalesce(v_distance->>'method','') = ''
    or length(v_distance->>'method') > 100
    or v_metadata_detected_at is null
    or v_metadata_detected_at > now() + interval '5 minutes'
    or v_metadata_detected_at < now() - interval '30 days' then
    raise invalid_parameter_value using message = 'Los metadatos de la detección no pasaron validación.';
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

  insert into public.incidents (id,robot_id,title,description,evidence_path,detection_metadata,priority,status,created_at,risk_review_status,risk_proposed_priority)
  values (p_incident_id,p_robot_id,v_title,v_description,p_evidence_path,p_detection_metadata,v_effective_priority,'Active',p_detected_at,v_review_status,v_proposed_priority)
  on conflict (id) do nothing;

  insert into public.obstacles (id,robot_id,incident_id,classification,description,source,status,detected_at)
  values (p_obstacle_id,p_robot_id,p_incident_id,v_classification,v_description,'Scanner','Detected',p_detected_at)
  on conflict (id) do nothing;

  insert into public.robot_events (robot_id,incident_id,scanner_report_id,event_type,severity,description,occurred_at)
  values (p_robot_id,p_incident_id,p_scanner_event_key,'Scanner Detection',v_event_severity,v_title || ' · ' || p_distance_meters::text || ' m · Prioridad ' || v_effective_priority,p_detected_at)
  on conflict (scanner_report_id) where scanner_report_id is not null do nothing;

  -- Toda propuesta Critical queda High/Pending. La alerta solo se crea desde
  -- review_scanner_critical_incident después de confirmación autorizada.

  return p_incident_id;
end;
$$;

revoke all on function public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamptz,text,jsonb) from public, anon;
grant execute on function public.record_scanner_report_bundle(uuid,uuid,uuid,uuid,text,text,text,text,numeric,numeric,text,timestamptz,text,jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
