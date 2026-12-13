# Plan de validación SQL aislada

**Estado al 2026-12-09:** QA local ejecutado con 101/101 aserciones aprobadas (0 fallidas, 0 errores); evidencia en [resultado QA](SQL_QA_RESULTADO_2026-12-09.md). Esta ejecución usa el snapshot actual sin datos y valida el estado actual más las migraciones locales seleccionadas. No equivale a reproducir toda la cadena histórica: falta el esquema previo a `202611230001`.

## Requisitos para una reproducción fiel

1. Docker Desktop instalado y su motor Linux disponible mediante `dockerDesktopLinuxEngine`. En el reintento del 2026-12-08, `docker version` respondió con cliente y servidor Docker 29.9.2 (Docker Desktop 4.98.0).
2. Supabase CLI local. `psql`/`pg_config` no están disponibles en PATH; la ejecución se realizó usando `psql` dentro del contenedor local.
3. Para reproducir toda la cadena histórica, se requiere un volcado **solo de esquema, sin datos**, del esquema operacional `public` justo antes de `202611230001_sensor_ingestion.sql`. El proyecto principal no contiene ese esquema base; no se debe sustituir por el baseline de `ExceptionOps-Robotics-sqltests`.
4. Las dependencias de plataforma que Supabase local proporciona (roles y esquemas `auth`/`storage`, funciones y extensiones requeridas por las migraciones). Las pruebas que ejerciten backfills requieren fixtures sintéticos, nunca datos operativos.

## Ejecución QA realizada

1. Se creó un stack local Supabase desechable con identificador único, aislado de las copias protegidas y de Odoo.
2. Se restauró `exceptionops-current-schema.sql`, después de comprobar que no contiene `INSERT`, `COPY` ni `setval`. El snapshot ya representa las migraciones `202612010001` y `202612030001`.
3. Se aplicaron en orden las doce migraciones pendientes incluidas en el QA, incluida la corrección local `202612090002_revoke_anon_admin_rpcs.sql`.
4. Se ejecutaron los doce archivos de prueba SQL con pgTAP en el PostgreSQL aislado y se guardaron los resultados TAP y el código de salida.
5. Resultado: **101 aprobadas, 0 fallidas, 0 errores**, en 12 archivos. Evidencia: `docs/sql-qa-results/2026-12-09/` y [informe](SQL_QA_RESULTADO_2026-12-09.md).

Esta ejecución valida el esquema actual exportado más las migraciones pendientes en orden. **No valida una reproducción histórica completa desde antes de `202611230001`**.

## Cobertura

| Migración(es) | Archivo de prueba | Aserciones |
|---|---|---:|
| `202611230001_sensor_ingestion.sql` | `sensor_ingestion.sql` | 10 |
| `202611270001_demo_requests.sql` | `demo_requests.sql` | 8 |
| `202611290001_user_registration_access.sql` | `user_registration_access.sql` | 10 |
| `202611290002_admin_user_actions.sql` | `admin_user_actions.sql` | 8 |
| `202612010001_profile_admin_integrity.sql` | `admin_integrity.sql` | 6 |
| `202612020001_mobile_scanner_pairing.sql` | `mobile_scanner_pairing.sql` | 10 |
| `202612020002_incident_evidence.sql` | `incident_evidence.sql` | 7 |
| `202612030001_scanner_report_bundle.sql` | `scanner_report_bundle.sql` | 10 |
| `202612050001`–`202612050002` | `scanner_critical_review.sql` | 12 |
| `202612050003_supervisor_technician_directory.sql` | `supervisor_technician_directory.sql` | 8 |
| `202612050004_assignment_read_scope.sql` | `assignment_read_scope.sql` | 8 |
| `202612090001_scanner_insert_contract.sql` | `scanner_insert_contract.sql` | 4 |
| **Total** | **12 archivos** | **101** |

El fix `202612090002_revoke_anon_admin_rpcs.sql` se comprobó en el QA mediante las pruebas de permisos de RPC administrativas. El test de revisión crítica se ajustó para comparar la expresión normalizada de política que devuelve PostgreSQL.

## Pendiente para validación histórica

Falta `exceptionops-pre-202611230001-public-schema.sql` o un backup schema-only equivalente de esa fecha, con el DDL real de tablas operativas, tipos, defaults, secuencias, constraints, índices, funciones, triggers, políticas, grants y extensiones. No se conectará a Supabase remoto para obtenerlo. Sin ese archivo no se debe afirmar que se reprodujo toda la cadena histórica.

La salida TAP, metadata, SHA-256 del snapshot y las migraciones aplicadas están conservadas en `docs/sql-qa-results/2026-12-09/`. No se modificaron las copias `local`/`sqltests` ni recursos de Odoo.
