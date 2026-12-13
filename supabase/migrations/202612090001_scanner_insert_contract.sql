-- Align the scanner RPC insert values with the operational schema checks.
-- This is forward-only and preserves all legacy accepted values.
begin;

alter table public.obstacles
  drop constraint if exists ck_obstacles_source;
alter table public.obstacles
  add constraint ck_obstacles_source
  check (source in ('integration','manual','simulation','Scanner')) not valid;

alter table public.obstacles
  drop constraint if exists ck_obstacles_status;
alter table public.obstacles
  add constraint ck_obstacles_status
  check (status in ('detected','analyzing','managed','cleared','Detected')) not valid;

-- Existing rows are unchanged. These defaults satisfy the legacy event table's
-- NOT NULL contract when the scanner RPC omits its generated event ID/metadata.
alter table public.robot_events
  alter column event_id set default gen_random_uuid(),
  alter column metadata set default '{}'::json;

commit;
