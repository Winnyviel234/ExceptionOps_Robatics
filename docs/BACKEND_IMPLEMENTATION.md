# Backend implementation

## Scope

This change adds an isolated hardware-ingestion path without changing Angular components, templates, styles, navigation, or visual assets. Existing operational tables are not altered because their live schema is absent from the project.

## Components

- `supabase/migrations/202611230001_sensor_ingestion.sql`: additive, idempotent tables `eo_sensor_measurements` and `eo_obstacle_detections`, indexes, RLS, and grants.
- `supabase/functions/ingest-sensor-data/index.ts`: shared-token protected Edge Function; validates and stores HC-SR04 readings using the server-side service key.
- `supabase/functions/_shared/sensor-validation.mjs`: payload normalization and deterministic SHA-256 idempotency key.
- `hardware/arduino/hc-sr04-bridge/hc-sr04-bridge.ino`: UNO R3 serial sender example.
- `hardware/python-bridge/bridge.py`: serial reader, UTC bridge timestamp, HTTPS sender, retries, and local JSONL spool.
- `tests/backend/sensor-validation.test.mjs`: offline Node tests for input validation and idempotency.

The Edge Function stores all accepted hardware readings. Readings outside the HC-SR04 operating range (2–400 cm) are persisted with `reading_status=out_of_range` and do not create a candidate. A valid reading creates an `eo_obstacle_detections` candidate only when `EXCEPTIONOPS_OBSTACLE_THRESHOLD_CM` is configured and the measured distance is at or below it. This candidate is an operational signal, not a safety-rated decision.

The new records intentionally remain separate from the existing public `obstacles` and `incidents` tables until their actual columns and relationships are verified. No automatic incident is created and no physical robot command is sent.

## Configure and deploy

1. Review the current Supabase schema and policies against `docs/DATABASE_SCHEMA.md` before applying anything.
2. Apply `supabase/migrations/202611230001_sensor_ingestion.sql` through the Supabase SQL editor or the team's existing migration workflow. The migration creates only the two `eo_` tables and indexes; it does not drop rows or alter existing tables.
3. Configure Edge Function secrets in the Supabase project:
   - `EXCEPTIONOPS_SENSOR_INGEST_TOKEN`: a newly generated, high-entropy secret shared only with the local bridge.
   - `EXCEPTIONOPS_OBSTACLE_THRESHOLD_CM`: optional value from 0 to 400. Leave unset to store raw readings without creating candidates.
   - Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Do not add the service key to Angular, `.env.example`, the Arduino sketch, or bridge source.
4. Deploy `ingest-sensor-data` with gateway JWT verification disabled only for this function, because the bridge uses its dedicated bearer token rather than a Supabase user session. The function itself rejects requests without the configured token. Keep that token private and rotate it if exposed.
5. Install PySerial and follow `hardware/protocol/README.md` to configure the bridge and upload the example sketch.

No remote migration, deployment, secret creation, or hardware test was performed. A read-only GET to the PostgREST schema catalog returned HTTP 401; no records or SQL were accessed.

## Local tests

Run offline validation tests with:

```powershell
node --test tests/backend/sensor-validation.test.mjs
```

A full Edge Function smoke test, SQL/RLS verification, Realtime check, and physical sensor test require the target Supabase project and hardware.

## Backup

Use `scripts/backup/backup-postgres.ps1` with `DATABASE_URL` set in the calling shell and `pg_dump` installed. Review `docs/BACKUP_RESTORE.md`; this project has not run or verified a backup/restore against the remote database.

