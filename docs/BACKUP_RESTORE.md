# Backup y restauración de PostgreSQL

## Archivos disponibles en la entrega

- `exceptionops-current-schema.sql`: snapshot schema-only exportado desde Supabase y entregado por la usuaria. No contiene filas `INSERT`/`COPY`; es una referencia del esquema de `public`, no un backup actual de datos ni una reconstrucción histórica pre-migraciones.
- `scripts/backup/backup-postgres.ps1`: genera desde una base autorizada `database_schema.sql`, `database_data.sql`, `full_backup.sql` y `SHA256SUMS.txt` usando `pg_dump`.
- `scripts/backup/restore-postgres.ps1`: restaura un archivo en un destino separado tras pedir la confirmación literal `RESTORE`.

**No se creó un backup de datos ni se ejecutó restauración para esta entrega.** No se conectó a Supabase durante este trabajo. No uses el snapshot schema-only para afirmar que existe un backup restaurable.

## Crear un backup completo

Requisitos: PowerShell, `pg_dump` disponible en `PATH`, y una URI PostgreSQL del ambiente autorizado que incluya base de datos. Obtén la URI de un gestor de secretos o del responsable del entorno; no la pegues en documentación, código, chat ni historial de comandos.

Configura `DATABASE_URL` en el proceso de PowerShell desde el gestor de secretos aprobado (no como literal en el script, el historial o un archivo compartido) y ejecuta:

```powershell
.\scripts\backup\backup-postgres.ps1
Remove-Item Env:DATABASE_URL
```

El script crea una carpeta fechada en `database/backups/`. Verifica que termine sin error y conserva el manifiesto junto con los archivos en una ubicación de acceso restringido. El SQL de datos puede contener información personal u operativa; no lo agregues a Git ni lo distribuyas sin autorización.

## Restaurar en una base separada

Requisitos: `psql` y una base destino vacía, aislada y aprobada. Revisa el archivo y su hash antes de restaurar. Define `RESTORE_DATABASE_URL` desde el gestor de secretos y ejecuta:

```powershell
.\scripts\backup\restore-postgres.ps1 -BackupFile '.\database\backups\<fecha>\full_backup.sql'
Remove-Item Env:RESTORE_DATABASE_URL
```

El script muestra el host/base y exige escribir `RESTORE`. No apuntes a producción. La transacción única cancela el archivo completo si falla, pero debes confirmar configuración, extensión y permisos del destino antes del intento.

## Restricciones de compatibilidad

Un dump Supabase puede incluir referencias a `auth`, `storage`, `vault`, extensiones y roles del proveedor. Un PostgreSQL genérico no necesariamente contiene esas dependencias. El snapshot existente no debe cargarse directamente en una base vacía sin plan de reconstrucción verificado. Revisa [diagrama de base](DATABASE_ERD.md), [plan de validación SQL](SQL_VALIDATION_PLAN.md) y [auditoría del esquema](LOCAL_SCHEMA_RECONSTRUCTION_AUDIT.md).

Una copia full respaldada por `pg_dump` aún requiere una prueba de restauración separada para considerarse verificada. Documenta fecha, origen, alcance, hash, logs y resultado de las verificaciones post-restauración.
