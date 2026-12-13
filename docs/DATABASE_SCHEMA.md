# Database schema — audited and added backend objects

## Existing schema (not defined in repository)

The current app and `supabase/01_profiles_and_access.sql` assume public tables for robots, incidents, alerts, obstacles, categories, robot events, assignments, comments, status histories, audit logs, system settings, user sessions, and profiles. No `CREATE TABLE` definition for the operational model or shared CSV schema is present. Column types, primary/foreign keys, indexes, and actual remote policies therefore remain unverified.

The existing access script adds `profiles` and role helpers, and assumes the tables above exist. Do not treat it as a complete schema migration or run it against a database until the actual schema and old permissive policies have been reviewed.

## New isolated objects

The new migration adds:

### `public.eo_sensor_measurements`

- `id uuid` primary key.
- `device_id`, `robot_id`, `sensor_id` text identifiers.
- `measurement_type='ultrasonic_distance'`.
- `distance_cm numeric(10,2)`, `reading_status` (`valid` / `out_of_range`), `unit='cm'`, `source='hardware'`.
- `event_key` unique SHA-256 identity for deduplication.
- `measured_at`, `timestamp_source`, sanitized JSON payload, and server `received_at`.
- Indexes for robot/time and sensor/time.

### `public.eo_obstacle_detections`

- One row per source measurement, with restrictive foreign key and unique `measurement_id`.
- Device/robot/sensor identifiers, `classification`, `distance_cm`, configured `threshold_cm`, workflow `status`, and timestamps.
- Indexes for robot/time and status/time.

No FK points into the legacy `robots` table because its key type and actual schema are unknown. The migration enables RLS and grants table access only to `service_role`; browser roles receive none. The Edge Function uses this backend-only path.

## Relationship to current operational model

The new detection candidates are not yet linked to legacy `obstacles` or `incidents`. Confirm the live schema and intended ownership before adding foreign keys, mapping RPCs, or workflow triggers. No existing operational table is altered by this migration.
