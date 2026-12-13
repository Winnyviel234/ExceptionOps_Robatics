# ExceptionOps Robotics — informe del entorno local

Fecha: 2026-12-06  
Ruta: C:\Users\Administrator\Downloads\exceptionops-robotics-download\ExceptionOps-Robotics

## Estado

**El entorno local nuevo no se inició.** La inspección encontró dos bloqueos que impiden hacerlo de forma segura: Docker Desktop no es accesible desde esta sesión, y el repositorio no contiene el esquema base de las tablas operativas que las migraciones necesitan. No se aplicó ninguna migración y no se modificó Docker, Supabase remoto ni archivos de configuración/migración del proyecto.

Esto no es un backend local funcional todavía. Solo se verificaron algunos datos de configuración y puertos.

## Contenedores, redes, volúmenes y Odoo

Se intentaron, en modo lectura:

- docker ps -a
- docker network ls
- docker volume ls

Los tres fallaron con “permission denied while trying to connect to the Docker API at npipe:////./pipe/dockerDesktopLinuxEngine”.

También se inspeccionaron el servicio com.docker.service y los procesos Docker Desktop/com.docker.backend; no aparecieron en la consulta. Por eso no se pudo listar contenedores, redes o volúmenes, ni identificar recursos Odoo con certeza. No se detuvo, creó, eliminó ni modificó recurso Docker alguno. Odoo no fue tocado.

## Puertos y configuración encontrada

supabase/config.toml solo declara db.port = 55432; API y los otros servicios conservan valores predeterminados de Supabase CLI.

Se consultaron listeners TCP para 54320–54329 y 55432–55439. No se encontraron listeners en esos puertos durante la inspección. Esto indica que estaban libres como sockets TCP en ese momento; no reemplaza la inspección Docker requerida ni garantiza que sigan libres al iniciar.

| Servicio | Puerto configurado o predeterminado esperado | Resultado de listener |
|---|---:|---|
| PostgreSQL del proyecto | 55432 (configuración local) | Sin listener |
| Shadow DB | 54320 (predeterminado CLI) | Sin listener |
| API local (Kong; expone Auth, PostgREST, Realtime, Storage y Functions) | 54321 (predeterminado CLI) | Sin listener |
| DB predeterminada de Supabase | 54322 | Sin listener |
| Studio | 54323 (predeterminado CLI) | Sin listener |
| Inbucket/correo de desarrollo | 54324 (predeterminado CLI) | Sin listener |
| Otros puertos del rango consultado | 54325–54329, 55433–55439 | Sin listener |

No se cambió config.toml ni se asignaron puertos nuevos: la verificación de redes/recursos Docker quedó bloqueada.

## Aislamiento y enlace local

La carpeta contiene supabase/.temp/project-ref con jxjvymcyqycnsjrmcpvb, además de metadatos linked-project.json. Eso significa que la CLI de esta copia mantiene un enlace al proyecto remoto exceptionops-dev.

supabase start inicia el stack local, pero los comandos de CLI que usan --linked pueden dirigirse al remoto. En esta tarea no se ejecutó ningún comando remoto ni se cambió el enlace. Antes de considerar este directorio completamente aislado, conviene preparar una copia local sin metadatos de enlace, sin borrar archivos del proyecto original. No correr db push, db reset ni migration repair.

## Migraciones y dependencias

Migraciones presentes (12):

1. 202611230001_sensor_ingestion.sql
2. 202611270001_demo_requests.sql
3. 202611290001_user_registration_access.sql
4. 202611290002_admin_user_actions.sql
5. 202612010001_profile_admin_integrity.sql
6. 202612020001_mobile_scanner_pairing.sql
7. 202612020002_incident_evidence.sql
8. 202612030001_scanner_report_bundle.sql
9. 202612050001_scanner_detection_metadata.sql
10. 202612050002_scanner_critical_review.sql
11. 202612050003_supervisor_technician_directory.sql
12. 202612050004_assignment_read_scope.sql

Según la evidencia remota proporcionada, las primeras ocho están registradas. El estado remoto de las cuatro versiones 20261205 no fue confirmado en este turno. El intento de npx supabase migration list --remote falló porque el entorno de Codex no tiene token CLI. No se obtuvo un listado remoto nuevo.

No hay una migración de esquema base para las siguientes tablas operativas, que el frontend y/o las migraciones posteriores esperan:

- robots
- incidents
- alerts
- obstacles
- obstacle_categories
- robot_events
- incident_assignments
- incident_comments
- obstacle_status_history
- robot_status_history
- audit_logs
- system_settings
- user_sessions

La migración 202612010001 requiere además public.users existente y vacía, y las tablas/columnas de identidad de ocho relaciones. La evidencia indica que public.users tiene cero filas remotamente, pero el arranque local anterior reportó que no existe. La cadena actual no crea esta tabla ni las tablas operativas anteriores. Crear únicamente public.users no resolvería el resto de dependencias.

Otras dependencias relevantes:

- 202612020001 necesita profiles y robots.
- 202612020002 altera incidents y Storage.
- 202612030001 espera incidents, robots, obstacles, alerts y robot_events.
- Las cuatro versiones 20261205 modifican incidents, alerts, robot_events, perfiles, políticas y/o incident_assignments; no crean tablas base.

No se inició la migración local: hacerlo ahora podría aplicar las primeras migraciones y fallar después en 202612010001 o en otras referencias ausentes, dejando un estado parcial.

## Servicios y validación

| Componente | Estado |
|---|---|
| PostgreSQL local | No iniciado; no se pudo consultar con pg_isready/psql |
| Auth local | No iniciado/verificado |
| PostgREST local | No iniciado/verificado |
| Realtime local | No iniciado/verificado |
| Storage local | No iniciado/verificado |
| Edge Functions local | Runtime no iniciado/verificado |
| Studio | No iniciado/verificado |
| Salud de contenedores | No disponible por falta de acceso a Docker API |
| Efecto sobre Odoo | Ningún recurso fue modificado; el inventario de Odoo no pudo verificarse |

## Problemas que impiden continuar

1. Docker Desktop/API no está disponible para esta sesión; por ello no se puede cumplir la inspección obligatoria de contenedores, redes y volúmenes antes de crear el stack.
2. El repositorio no contiene el esquema base de las tablas operativas que requieren las migraciones.
3. El directorio Supabase actual conserva enlace CLI al proyecto remoto.
4. El estado actual de las cuatro migraciones 20261205 no fue verificado.

## Próximo paso seguro para reconstruir

1. Habilitar acceso de solo lectura a Docker Desktop o ejecutar los listados desde una terminal autorizada. Identificar Odoo por nombre, labels, redes, volúmenes y puertos antes de crear cualquier recurso.
2. Obtener un dump solo de esquema, sin datos, de una fuente aprobada que incluya tablas, columnas, tipos, defaults, PK/FK, checks, índices, secuencias, funciones, triggers, RLS/grants/policies y extensiones. No derivar DDL de any ni de formularios.
3. Decidir si el baseline será previo a 202611230001 o un snapshot del esquema remoto actual. No cargar un snapshot final y volver a ejecutar encima las migraciones que ya contiene.
4. Usar una copia local aislada de este repositorio/configuración para que comandos remotos con --linked no alcancen producción.
5. Solo cuando el esquema base y las dependencias estén completos y revisados, iniciar Supabase local. En ese momento, validar salud y migraciones separadamente; si una migración no puede completarse, reportar infraestructura disponible pero backend incompleto.

## Comandos de verificación e inicio/parada

Los listados de Docker son de solo lectura:

    docker ps -a --format "table {{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"
    docker network ls
    docker volume ls

Una vez que Docker sea accesible y el baseline esté listo, desde la carpeta de una copia local aislada:

    npx supabase start
    npx supabase status
    npx supabase migration list --local

Para detener únicamente el stack local de Supabase de esa copia:

    npx supabase stop

No usar comandos globales de parada o limpieza de Docker. No usar --linked para los comandos de desarrollo local.

## Archivos consultados

- supabase/config.toml
- supabase/.temp/project-ref y metadatos de supabase/.temp
- las 12 migraciones locales y SQL de acceso/perfiles
- contratos y consultas de src/app/app.component.ts y src/app/data.service.ts
- docs/DATABASE_SCHEMA.md, docs/DEVELOPMENT_AUDIT.md y documentación de acceso/QA

No se crearon contenedores ni volúmenes; no hay servicios ni migraciones iniciadas en este entorno.


## Actualización de inventario Docker (evidencia compartida por la usuaria)

La salida de docker inspect compartida en la conversación identifica estos contenedores Odoo. Esta sesión no pudo volver a leer Docker Engine; por tanto, se registra como evidencia proporcionada por la usuaria, no como inspección independiente actual.

- enterprise-190-odoo-1: monta el volumen nombrado enterprise-190_odoo-data en /var/lib/odoo y un volumen anónimo en /mnt/extra-addons; tiene además bind mounts de configuración y addons.
- sistema-de-condominios-odoo--kabay-sdc-odoo-1: monta sistema-de-condominios-odoo-_kabay-sdc-odoo-data en /var/lib/odoo, además de bind mounts de configuración, addons y logs.
- sistema-de-condominios-odoo--kabay-sdc-db-1: monta sistema-de-condominios-odoo-_kabay-sdc-postgres-data en /var/lib/postgresql/data y bind mounts de configuración PostgreSQL.
- enterprise-190-db-1: monta enterprise-190_db-data en /var/lib/postgresql/data/pgdata y un volumen anónimo en /var/lib/postgresql/data.

No tocar ni reutilizar estos contenedores o volúmenes. La red completa y el inventario íntegro de volúmenes siguen pendientes porque docker network ls y docker volume ls fallaron en la sesión por acceso denegado a la API Docker. Tampoco se pudo refrescar el mapa de puertos de esos contenedores.
# Actualización tras recibir inventario Docker y configurar puertos locales

La evidencia compartida confirma que los cuatro contenedores Odoo estaban detenidos y sin puertos publicados: enterprise-190-odoo-1 (Exited 137), sistema-de-condominios-odoo--kabay-sdc-odoo-1 (Exited 0), sistema-de-condominios-odoo--kabay-sdc-db-1 (Exited 0) y enterprise-190-db-1 (Exited 0). Sus redes son enterprise-190_default y sistema-de-condominios-odoo-_kabay-sdc-net. No se interactuó con ellos.

Los volúmenes informados fueron: enterprise-190_db-data, enterprise-190_odoo-data, sistema-de-condominios-odoo-_kabay-sdc-odoo-data, sistema-de-condominios-odoo-_kabay-sdc-postgres-data, 641560dff2ce3b63f207dabf2599eac1e94d52214087d4735d7c186273e06a8c, e130540ec83abf5e0fbdc79a520636c379b0fcfb10250010cde5670f91ddcaa9, 78d8a239162ca5d0cbacc2d432ab0ddb14e61e0cdc45d8ff0f076226725db6c2 y ce4a9936bbb866b8306edd87356d5e773c49af2158d081898101c2842c0a3db3. Los dos últimos hashes no se pudieron asociar con confianza. Ninguno fue modificado.

Se configuró en supabase/config.toml el project_id exceptionops-local y puertos locales: shadow DB 55430, API 55431, PostgreSQL 55432, Studio 55433, Mailpit UI/SMTP/POP3 55434/55435/55436, Analytics/Vector 55437/55438 e inspector de Edge Runtime 55439. Los puertos no tenían listeners en la última comprobación local; la salida Docker recibida tampoco mostraba puertos publicados. Supabase documenta project_id como identificador para separar proyectos locales y estos puertos como configuración local. La separación de volúmenes depende de ese project_id.

No se inició Docker/Supabase ni se aplicó migración: esta sesión aún recibe permission denied al conectar con la API Docker, y las definiciones base operativas siguen ausentes. El esquema no está listo para un arranque que ejecute migraciones. La carpeta supabase/.temp aún conserva el ref remoto; no usar comandos --linked. El start de Supabase CLI es un destino local, pero cualquier comando explícitamente linked se mantiene prohibido para esta tarea.


## Actualización: dump de esquema remoto recibido

El dump generado por la usuaria en %TEMP%\exceptionops-public-schema.sql tiene 75,808 bytes y 1,868 líneas. Se comprobó que no contiene instrucciones INSERT ni COPY de filas. Es una exportación de DDL del esquema public; no se ejecutó ni se cargó.

El dump incluye 21 definiciones de tabla public, incluidas las tablas operativas que faltaban localmente: robots, incidents, alerts, obstacles, obstacle_categories, robot_events, incident_assignments, incident_comments, obstacle_status_history, robot_status_history, audit_logs, system_settings, user_sessions, users y las tablas eo_* de sensores/vinculación. Incluye además alembic_version. public.users tiene definición pero no filas según la evidencia de la usuaria; contiene una columna legacy password_hash, sin datos exportados. No se importó ninguna fila.

El estado observado en el dump confirma que las migraciones 202612050001–202612050004 no están reflejadas todavía: faltan detection_metadata y risk_review_* en incidents; no aparece review_scanner_critical_incident ni list_assignable_technicians; assignments_read sigue permitiendo SELECT a los tres roles. Por tanto, estas cuatro migraciones quedan confirmadas como pendientes en el momento del dump.

### Bloqueos de compatibilidad detectados antes del arranque

- La función remota record_scanner_report_bundle inserta obstacles.source='Scanner', pero ck_obstacles_source solo admite integration/manual/simulation. Además inserta status='Detected', mientras ck_obstacles_status solo admite detected/analyzing/managed/cleared. La política del escáner requiere source='Scanner'. El reporte del escáner falla al insertar el obstáculo.
- robot_events.event_id es NOT NULL sin default y metadata es JSON NOT NULL sin default. La RPC inserta robot_events sin proporcionar ninguno de esos dos campos; por tanto la inserción del evento falla.
- alerts.source es NOT NULL sin default. Las rutas de reporte/revisión del escáner omiten source. Además los checks de alerts aceptan severidad/estado en minúsculas, mientras las funciones escriben Critical y Active.
- Las longitudes de la RPC pueden superar el DDL: incidents.title varchar(160), incidents.description varchar(500), obstacles.classification varchar(80) y obstacles.description varchar(500), mientras la función construye valores de hasta 240, 120 y 3000 caracteres respectivamente. alerts tiene título 160 y descripción 500, también frente a cadenas generadas de hasta 240/3000.
- alerts y obstacles conservan dos FK sobre incident_id: las base ON DELETE SET NULL y las scanner ON DELETE RESTRICT NOT VALID. La restricción scanner es más estricta para las nuevas operaciones y debe preservarse hasta decidir una consolidación.
- El dump de schema public no contiene las filas/configuración de Storage. Aunque 202612020002 figure aplicada remotamente, el bucket incident-evidence y las políticas sobre storage.objects no quedan demostrados por este archivo. Para un entorno local de evidencia se debe reproducir esa migración o revisar Storage por separado.

### Protección del último administrador y sesiones

El dump confirma dos protecciones simultáneas sobre profiles:

- exceptionops_protect_last_admin_update y exceptionops_protect_last_admin_delete ejecutan exceptionops_protect_last_active_admin(), con advisory lock 728431905221 y requisito READ COMMITTED.
- protect_last_admin cubre UPDATE y DELETE con protect_last_exceptionops_admin(), que usa advisory lock 74012026.

Las funciones son redundantes y tienen locks distintos; sin embargo, el trigger exceptionops_* se ejecuta también en ambas operaciones y toma un lock común antes de contar administradores. La duplicación no demuestra por sí sola una carrera, pero mantiene verificaciones/errores y requisitos de aislamiento distintos. No se modificó ninguna protección.

El dump confirma user_sessions con id uuid, user_id uuid nullable, token_hash varchar(64) unique, created_at, expires_at, revoked_at y user_id_snapshot. RLS solo permite SELECT propio y authenticated no recibe escritura. No hay trigger en user_sessions. exceptionops_snapshot_profile_references sí conserva user_id_snapshot al borrar un perfil. No se necesita un trigger de validación de escritura mientras la tabla siga siendo de lectura desde el cliente.

### Decisión de arranque

No iniciar el stack todavía. Hay DDL base disponible, pero también se hallaron incompatibilidades que impiden que el flujo de escáner funcione correctamente y la sesión de Codex sigue sin acceso al Docker Engine. No se aplicaron las migraciones 05, no se cargó el dump y no se cambió la base remota. La migración local debe continuar detenida hasta preparar y revisar una corrección local aislada de estos contratos y conseguir acceso Docker.
