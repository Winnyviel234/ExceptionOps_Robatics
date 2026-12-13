# Auditoría de reconstrucción del esquema local

Fecha: 2026-12-06  
Repositorio: C:\Users\Administrator\Downloads\exceptionops-robotics-download\ExceptionOps-Robotics

## Alcance

Inspección local de migraciones, SQL de RLS, pruebas, consultas y contratos del frontend. No se editó código de aplicación, no se ejecutaron migraciones ni comandos remotos de escritura. La evidencia remota se toma de lo reportado por el usuario: versiones registradas hasta 202612030001; public.users con cero registros; ocho FK de identidad a profiles(id) ON DELETE SET NULL; un admin activo; dos triggers de protección con funciones/bloqueos diferentes y ningún trigger remoto de identidad en user_sessions.

La CLI no pudo actualizar la comparación remota en esta sesión porque no tiene acceso a las credenciales de Supabase. El comando de listado falló con AccessTokenRequiredError.

## Conclusión

El repositorio no contiene una definición base suficiente para reconstruir el esquema operativo local. El esquema remoto reportado no coincide con lo que la cadena local puede crear desde cero: faltan tablas base, incluida public.users, que 202612010001 exige explícitamente que exista y esté vacía. No se deben inventar definiciones ni intentar aplicar esta cadena hasta obtener una fuente verificada del esquema.

## Inventario de migraciones

Las 12 migraciones locales, por versión:

1. 202611230001_sensor_ingestion.sql — crea eo_sensor_measurements y eo_obstacle_detections.
2. 202611270001_demo_requests.sql — crea demo_requests.
3. 202611290001_user_registration_access.sql — crea profiles y funciones/políticas de acceso.
4. 202611290002_admin_user_actions.sql — añade/actualiza operaciones administrativas sobre profiles.
5. 202612010001_profile_admin_integrity.sql — migra ocho FK de identidad; depende de public.users vacía y tablas operativas existentes.
6. 202612020001_mobile_scanner_pairing.sql — crea tablas de emparejamiento; requiere profiles y robots.
7. 202612020002_incident_evidence.sql — añade evidencia a incidents y políticas Storage.
8. 202612030001_scanner_report_bundle.sql — enlaza incidentes, obstáculos, alertas y eventos del escáner.
9. 202612050001_scanner_detection_metadata.sql — añade metadatos y revisión a incidents.
10. 202612050002_scanner_critical_review.sql — agrega revisión crítica y restringe las políticas.
11. 202612050003_supervisor_technician_directory.sql — crea RPC del directorio de técnicos.
12. 202612050004_assignment_read_scope.sql — cambia la política de lectura de asignaciones.

La evidencia remota confirma las primeras ocho. Las cuatro versiones del 5 de diciembre no aparecen en el último historial compartido; su estado remoto actual no puede confirmarse desde esta sesión.

## Tablas y columnas

### Tablas definidas en SQL local

- profiles: id uuid PK/FK auth.users(id) ON DELETE CASCADE; email/full_name text; role con valores admin/supervisor/technician; is_active boolean default false; admin_approved_at timestamptz; created_at y updated_at timestamptz default now().
- demo_requests: id uuid, email, created_at; validación de formato/longitud e índice único por email/día.
- eo_sensor_measurements y eo_obstacle_detections: tablas aisladas con restricciones, claves y defaults definidos en 202611230001; RLS y grants restringidos a service_role.
- eo_mobile_scanner_pairings y eo_mobile_scanner_attempts: tablas de sesión/código efímero con hashes, intentos, expiración, restricciones e índices; RLS y acceso de servidor.

### Tablas asumidas por frontend o SQL, sin DDL base local

robots; incidents; alerts; obstacles; obstacle_categories; robot_events; incident_assignments; incident_comments; obstacle_status_history; robot_status_history; audit_logs; system_settings; user_sessions; public.users.

Columnas observadas en app.component.ts, data.service.ts y los SQL:

- robots: id, model, function, status, health, is_active, created_at.
- incidents: id, robot_id, title, description, priority, status, created_at, updated_at; extensiones scanner: evidence_path, detection_metadata, risk_review_status, risk_proposed_priority, risk_reviewed_by, risk_reviewed_at.
- alerts: id, robot_id, incident_id, severity, title, description, status, created_at, acknowledged_at, resolved_at, updated_at.
- obstacles: id, robot_id, incident_id, classification, description, source, status, detected_at, updated_at, category_id.
- obstacle_categories: id, name, description, color_code, is_active, created_at.
- robot_events: event_id, robot_id, incident_id, scanner_report_id, event_type, severity, description, occurred_at.
- incident_assignments: id, incident_id, assigned_to_username, assigned_to_user_id, assigned_by_user_id, assigned_at, unassigned_at, assigned_by_username y snapshots de identidad.
- incident_comments: id, incident_id, author_user_id, author_username, comment, created_at, updated_at y snapshot.
- historiales: id, robot_id u obstacle_id, previous_status, new_status, changed_by_user_id, changed_by_username, reason, changed_at y snapshot.
- audit_logs: actor_user_id, actor_username, action, resource_type, resource_id, outcome, details, occurred_at, snapshot; el script supone id/sequence audit_logs_id_seq.
- system_settings: key, value, updated_by_user_id, updated_by_username, updated_at y snapshot.
- user_sessions: user_id y user_id_snapshot.

Estas listas son requisitos observados, no prueban tipos SQL, defaults ni constraints. El frontend no tiene tipos Supabase generados; usa datos genéricos y select('*').

## Relaciones y migración de integridad

Las ocho FK de identidad son:

1. audit_logs.actor_user_id
2. incident_assignments.assigned_by_user_id
3. incident_assignments.assigned_to_user_id
4. incident_comments.author_user_id
5. obstacle_status_history.changed_by_user_id
6. robot_status_history.changed_by_user_id
7. system_settings.updated_by_user_id
8. user_sessions.user_id

202612010001 requiere profiles y public.users; aborta si users no existe o no está vacía. Requiere además las tablas, columnas UUID de identidad y referencias sin huérfanos. Agrega snapshots y define ON DELETE SET NULL hacia profiles. La migración no crea tablas base ni copia registros de public.users.

Otras relaciones locales: profiles.id a auth.users(id); scanner pairing owner_user_id a profiles; incidents.risk_reviewed_by a profiles; y alerts/robot_events/obstacles incident_id a incidents. Las FK base entre incidentes, robots, comentarios, asignaciones e historiales no están definidas aquí.

## RLS, funciones y triggers

supabase/01_profiles_and_access.sql configura RLS, grants y políticas para tablas operativas existentes; no las crea y no es una migración numerada. Define helpers de perfil/rol, funciones de administración y políticas para las tablas del dashboard. Advierte que políticas de nombres desconocidos pueden permanecer; otras políticas permisivas se combinan con OR.

Localmente, exceptionops_protect_last_active_admin usa advisory lock 728431905221 y está asociado a dos triggers locales: update y delete. La evidencia remota indica dos triggers de protección con funciones y locks diferentes. Esta divergencia requiere comparar pg_trigger/pg_proc y probar concurrencia en QA; no se debe retirar ni reemplazar protección remota basándose solo en el SQL local.

No existe un trigger local conectado directamente a user_sessions. El trigger exceptionops_snapshot_profile_references antes del borrado de un perfil sí copia el user_id a user_id_snapshot. El frontend no escribe sesiones y el script concede solo lectura propia; actualmente no se aprecia necesidad de trigger de validación de escrituras. Si se añaden escrituras cliente, se deben revisar RLS/grants sin almacenar tokens en claro.

## Las cuatro migraciones 20261205

- 050001: columnas JSON/riesgo de incidents, checks, FK de revisor y sobrecarga RPC; necesita incidents y profiles.
- 050002: RPC de aprobación de riesgo crítico y restricciones RLS; necesita incidents, alerts, robot_events, roles, políticas y RPC previas.
- 050003: RPC list_assignable_technicians; necesita profiles y current_exceptionops_role().
- 050004: restringe lectura de incident_assignments por rol/usuario; necesita tabla, helper de rol y RLS.

Ninguna crea las tablas operativas base.

## Dependencias, riesgos y orden seguro

1. Obtener un dump de esquema sin datos de una fuente autorizada, incluyendo tablas, columnas, tipos, defaults, PK/FK, checks, índices, secuencias, funciones, triggers, políticas, grants y extensiones.
2. Determinar si el dump representa el esquema anterior a 202611230001 o el remoto actual posterior a 202612030001; no aplicar migraciones encima de un snapshot que ya las contiene.
3. Crear una copia local aislada a partir del DDL verificado. Incluir public.users vacía solo con su definición real si corresponde y todas las tablas requeridas por 010001.
4. Comparar catálogo y contratos frontend. Confirmar defaults usados por inserts (por ejemplo occurred_at, changed_at, IDs y audit_logs_id_seq).
5. Verificar RLS y triggers en QA con sesión autenticada y fixtures; comparar las dos protecciones de admin antes de decidir una implementación canónica.
6. Confirmar historial remoto actual de 20261205 y no repetir versiones registradas.
7. Mantener el baseline local fuera de producción y no desplegarlo automáticamente.

## Verificaciones seguras sugeridas

Desde PowerShell, listar los archivos:

    Get-ChildItem .\supabase\migrations -Filter '*.sql' | Sort-Object Name | Select-Object -ExpandProperty Name

Con Supabase CLI autenticada, el listado remoto es de lectura:

    npx supabase migration list --remote

El dump de esquema lee el remoto y escribe el archivo solo local:

    npx supabase db dump --linked --schema public -f "$env:TEMP\exceptionops-public-schema.sql"

Consulta de catálogo para triggers y funciones de profiles/user_sessions:

    select n.nspname, c.relname, t.tgname,
           pg_get_triggerdef(t.oid, true), p.proname,
           pg_get_functiondef(p.oid)
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_proc p on p.oid = t.tgfoid
    where not t.tgisinternal and n.nspname = 'public'
      and c.relname in ('profiles','user_sessions')
    order by c.relname, t.tgname;

No ejecutar db push, db reset o migration repair para esta auditoría.

## Fuentes locales revisadas

Las 12 migraciones, supabase/01_profiles_and_access.sql, supabase/config.toml, supabase/tests/*.sql, app.component.ts, data.service.ts, assignment-directory.mjs y documentación local de esquema, acceso, API y QA. No hay dump/backup operativo ni tipos Supabase generados en el repositorio.


## Addendum: contraste con el dump remoto de esquema

Se inspeccionó el dump schema-only que la usuaria generó con Supabase CLI. Tiene 21 tablas public y no contiene INSERT/COPY de filas. Aporta definiciones base de las tablas operativas ausentes en migrations locales. Se mantuvo como archivo temporal del sistema; no se ejecutó ni se cargó.

El dump confirma que 202612050001–004 no están aplicadas en el estado remoto exportado: no existen detection_metadata, risk_review_status, risk_proposed_priority, review_scanner_critical_incident ni list_assignable_technicians; assignments_read es todavía la política amplia de tres roles.

### Esquema remoto operativo confirmado

Se confirma el DDL real, incluyendo tipos y algunos defaults relevantes:

- robots: id varchar(40) PK, model/function varchar(120), status varchar(24), health integer, is_active boolean, created_at/updated_at timestamptz; id también es referenciado por incidentes, alertas, obstáculos y eventos.
- incidents: id uuid PK, robot_id varchar(40), title varchar(160), description varchar(500), priority varchar(12), status varchar(16), fechas timestamptz, evidence_path text.
- alerts: id uuid, robot_id varchar(40), incident_id uuid, title varchar(160), description varchar(500), severity/source/status varchar(12/16), source NOT NULL sin default; checks de severity y status exigen minúsculas.
- obstacles: id uuid, robot_id varchar(40), incident_id uuid, classification varchar(80), description varchar(500), source/status varchar(16), fechas y category_id uuid; el check de source permite integration/manual/simulation, no Scanner; el check de status permite detected/analyzing/managed/cleared en minúsculas.
- robot_events: event_id uuid NOT NULL sin default, metadata json NOT NULL sin default, robot_id varchar(40), event_type varchar(80), severity varchar(8), description varchar(500), occurred_at timestamptz, incident_id/scanner_report_id uuid.
- incident_assignments: id e incident_id uuid NOT NULL; usuarios UUID nullable; nombres y fechas; FK incident_id a incidents con ON DELETE CASCADE.
- incident_comments: id/incident_id uuid, autor uuid nullable, comment varchar(1000), fechas; FK a incidents ON DELETE CASCADE.
- histories: UUID ids, referencias a robot/obstacle, estados, actor UUID nullable, changed_at default now(), razón varchar(300), username y snapshot.
- audit_logs: id integer con audit_logs_id_seq, actor UUID nullable, action/resource/outcome, details json NOT NULL, occurred_at default now(), snapshot UUID.
- system_settings: key varchar(80), value varchar(160), actor UUID nullable, updated_at default now(), username y snapshot.
- user_sessions: id uuid, user_id UUID nullable, token_hash varchar(64) unique y NOT NULL, fechas de creación/expiración/revocación, snapshot; RLS de lectura propia, sin grants de escritura a authenticated.
- public.users: tabla legacy vacía según contexto del usuario; el dump incluye username, password_hash, role, is_active y timestamps. No se exportaron filas.

PK/FK, índices, checks y políticas observados están en el dump. Las ocho FK de identidad a profiles(id) ON DELETE SET NULL coinciden con la evidencia previa. También están las FK base de incidentes, comentarios, asignaciones, historiales, categorías y robots que faltaban en el repositorio.

### Contratos scanner incompatibles

La definición remota demuestra que el reporte del escáner no es ejecutable de forma consistente con sus restricciones actuales:

1. record_scanner_report_bundle usa source='Scanner' y status='Detected' para obstacles, pero checks solo permiten source integration/manual/simulation y status detected/analyzing/managed/cleared.
2. La misma RPC inserta robot_events sin event_id ni metadata, ambos NOT NULL y sin default.
3. Alerts exige source NOT NULL, pero la RPC no lo inserta; sus checks también esperan lowercase, mientras las funciones escriben Critical y Active.
4. La RPC permite construir títulos/descripciones de 240/3000 caracteres y clasificación de 120; las columnas limitan incident/alert titles a 160, descripciones a 500 y obstacle classification a 80.
5. alerts.incident_id y obstacles.incident_id tienen dos FK cada uno: una base ON DELETE SET NULL y una scanner ON DELETE RESTRICT NOT VALID. La conducta efectiva para nuevos enlaces es restrictiva.

Estas diferencias se deben corregir con una migración forward-only aprobada/local y un contrato RPC alineado; no se cambió ningún archivo SQL ni la base remota durante esta auditoría.

### Trigger de admin y user_sessions

El dump muestra las dos funciones/triggers remotos. La pareja exceptionops_* usa lock 728431905221 y exige READ COMMITTED; protect_last_admin usa otra función y lock 74012026. El trigger exceptionops_* cubre por sí mismo UPDATE y DELETE y toma un lock común, así que la presencia del segundo trigger no demuestra una carrera. Sí hay lógica duplicada, errores y comportamiento de aislamiento distintos. Se recomienda mantenerlos hasta completar pruebas de concurrencia y planear luego una sola implementación bajo revisión.

No hay trigger de identidad sobre user_sessions. El trigger BEFORE DELETE de profiles exceptionops_snapshot_profile_references copia user_id a user_id_snapshot, y RLS/grants actuales limitan el cliente a SELECT propio. No se propone trigger adicional.

### Implicación para el entorno local

El dump es un snapshot posterior a 202612030001 y anterior a las migraciones 20261205; además solo cubre schema public, no el estado de Storage. Se puede usar como referencia de un baseline local sin datos, pero no se debe cargar en el proyecto Supabase enlazado ni combinar con replay ciego: el baseline ya incluye efectos de las primeras ocho migraciones. Antes de arrancar localmente se necesita una estrategia aislada de snapshot + migraciones pendientes y corregir/revisar los contratos scanner.
