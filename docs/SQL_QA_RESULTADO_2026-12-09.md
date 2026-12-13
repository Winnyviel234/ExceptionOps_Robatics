# Resultado de validación SQL QA

**Fecha:** 9 de diciembre de 2026  
**Resultado:** 101 aprobadas, 0 fallidas, 0 errores de ejecución  
**Alcance:** contratos SQL contra el esquema actual exportado y las migraciones locales pendientes.

## Evidencia

- Doce archivos TAP, uno por cada archivo de prueba: [`docs/sql-qa-results/2026-12-09/`](sql-qa-results/2026-12-09/).
- `run-metadata.json` registra la versión del motor, el identificador QA, el hash del snapshot y los conteos.
- `migrations-applied.txt` conserva las doce versiones registradas por el stack local QA.
- Los archivos SQL ejecutados están en `supabase/tests/`; cada uno contiene su plan TAP y termina con `finish()` y `ROLLBACK`.

## Entorno

- Docker Engine 29.9.2.
- Supabase CLI 3.5.0.
- PostgreSQL Supabase `17.12.0.006`.
- Stack desechable independiente: `exceptionops-qa-ordered-20261209-hdea7j`, PostgreSQL local en `127.0.0.1:55822`.
- Snapshot usado: `exceptionops-current-schema.sql`, SHA-256 `6F0C2C5CA46668C40C7134C6A6C0D814D7A3DD92B1FEFD065B647893EE35E383`.

Antes de probar, confirmé que el snapshot no contenía instrucciones `INSERT`, `COPY` ni `setval`. Tras restaurarlo, las tablas `incidents`, `obstacles`, `robot_events` y `auth.users` estaban vacías. Las pruebas se ejecutaron con pgTAP dentro de ese stack; los registros de fixture quedan revertidos por las transacciones de prueba.

## Migraciones aplicadas en orden

El snapshot real ya contiene el esquema operativo existente. Encima de ese estado apliqué en orden las doce migraciones que necesitaban validación en este scratch:

1. `202611230001_sensor_ingestion.sql`
2. `202611270001_demo_requests.sql`
3. `202611290001_user_registration_access.sql`
4. `202611290002_admin_user_actions.sql`
5. `202612020001_mobile_scanner_pairing.sql`
6. `202612020002_incident_evidence.sql`
7. `202612050001_scanner_detection_metadata.sql`
8. `202612050002_scanner_critical_review.sql`
9. `202612050003_supervisor_technician_directory.sql`
10. `202612050004_assignment_read_scope.sql`
11. `202612090001_scanner_insert_contract.sql`
12. `202612090002_revoke_anon_admin_rpcs.sql`

Las pruebas también verificaron los efectos existentes de `202612010001_profile_admin_integrity.sql` y `202612030001_scanner_report_bundle.sql` que ya estaban en el snapshot; no ejecuté esos dos archivos por segunda vez.

## Corrección encontrada durante la validación

Las primeras ejecuciones revelaron que algunas funciones administrativas conservaban privilegios `EXECUTE` concedidos directamente al rol `anon`. Las migraciones anteriores revocaban `PUBLIC`, pero esa revocación no elimina un permiso concedido explícitamente a `anon`. Añadí `202612090002_revoke_anon_admin_rpcs.sql` como migración nueva, sin modificar las originales. Después de aplicarla, las pruebas de acciones administrativas y acceso de usuarios pasaron.

También ajusté la aserción final de `scanner_critical_review.sql`: PostgreSQL incluye casts y paréntesis al mostrar `pg_policies.with_check`, por lo que la comparación textual anterior podía fallar aunque la condición de bloqueo estuviera presente. La prueba ahora busca la secuencia semántica de la condición. No cambié la migración original.

## Límite de esta validación

Esta ejecución prueba un estado basado en un snapshot real sin filas y las doce migraciones indicadas. **No demuestra una reproducción histórica completa de las catorce migraciones desde el esquema anterior a `202611230001`**: ese dump previo todavía no está disponible. Por tanto, el snapshot actual no se presenta como baseline histórico ni se usó el baseline alternativo de `sqltests`.

No se conectó Supabase remoto, no se modificaron las copias `ExceptionOps-Robotics-local` ni `ExceptionOps-Robotics-sqltests`, y no se tocaron contenedores, redes ni volúmenes de Odoo.
