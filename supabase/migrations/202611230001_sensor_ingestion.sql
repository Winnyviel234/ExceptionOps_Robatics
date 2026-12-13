-- Versioned, additive storage for authenticated physical sensor ingestion.
-- Intentionally isolated from legacy operational tables until their live schema is verified.
begin;

create table if not exists public.eo_sensor_measurements (
  id uuid primary key default gen_random_uuid(),
  device_id text not null check (length(device_id) between 1 and 120),
  robot_id text not null check (length(robot_id) between 1 and 120),
  sensor_id text not null check (length(sensor_id) between 1 and 120),
  measurement_type text not null check (measurement_type = 'ultrasonic_distance'),
  distance_cm numeric(10, 2) not null check (distance_cm >= 0),
  reading_status text not null check (reading_status in ('valid', 'out_of_range')),
  unit text not null check (unit = 'cm'),
  source text not null check (source = 'hardware'),
  event_key text not null unique check (length(event_key) between 1 and 128),
  measured_at timestamptz not null,
  timestamp_source text not null check (timestamp_source in ('device', 'bridge', 'server_received')),
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);

create table if not exists public.eo_obstacle_detections (
  id uuid primary key default gen_random_uuid(),
  measurement_id uuid not null unique references public.eo_sensor_measurements(id) on delete restrict,
  device_id text not null,
  robot_id text not null,
  sensor_id text not null,
  classification text not null default 'Unclassified',
  distance_cm numeric(10, 2) not null check (distance_cm >= 0),
  threshold_cm numeric(10, 2) not null check (threshold_cm > 0),
  status text not null default 'New' check (status in ('New', 'Under Analysis', 'Classified', 'Converted to Incident', 'Dismissed', 'Invalid Reading')),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (distance_cm <= threshold_cm)
);

create index if not exists eo_sensor_measurements_robot_time_idx
  on public.eo_sensor_measurements (robot_id, measured_at desc);
create index if not exists eo_sensor_measurements_sensor_time_idx
  on public.eo_sensor_measurements (sensor_id, measured_at desc);
create index if not exists eo_obstacle_detections_robot_time_idx
  on public.eo_obstacle_detections (robot_id, detected_at desc);
create index if not exists eo_obstacle_detections_status_time_idx
  on public.eo_obstacle_detections (status, detected_at desc);

alter table public.eo_sensor_measurements enable row level security;
alter table public.eo_obstacle_detections enable row level security;

-- Edge Functions use the service role. Browser roles receive no access to raw sensor data.
revoke all on table public.eo_sensor_measurements from public, anon, authenticated;
revoke all on table public.eo_obstacle_detections from public, anon, authenticated;
grant all on table public.eo_sensor_measurements to service_role;
grant all on table public.eo_obstacle_detections to service_role;

comment on table public.eo_sensor_measurements is
  'Raw authenticated hardware measurements received by the ExceptionOps sensor ingestion Edge Function.';
comment on table public.eo_obstacle_detections is
  'Threshold-based candidates derived from valid ultrasonic readings; not a certified safety function.';

commit;
