-- Server-authoritative, one-time pairing for the browser/mobile obstacle scanner.
-- Existing robot, incident, and sensor tables are not modified by this migration.
begin;

create table if not exists public.eo_mobile_scanner_pairings (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  robot_id text not null check (length(robot_id) between 1 and 120),
  code_hash text unique,
  peer_id text not null unique check (length(peer_id) between 24 and 96),
  desktop_token_hash text not null,
  mobile_token_hash text,
  status text not null default 'pending' check (status in ('pending','connected','revoked','expired')),
  attempt_count smallint not null default 0 check (attempt_count between 0 and 5),
  expires_at timestamptz not null,
  connected_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'connected' or mobile_token_hash is not null)
);

create index if not exists eo_mobile_scanner_pairings_owner_created_idx
  on public.eo_mobile_scanner_pairings (owner_user_id, created_at desc);

create table if not exists public.eo_mobile_scanner_attempts (
  source_hash text primary key,
  window_started_at timestamptz not null,
  attempt_count smallint not null default 0 check (attempt_count between 0 and 5),
  blocked_until timestamptz
);

alter table public.eo_mobile_scanner_pairings enable row level security;
alter table public.eo_mobile_scanner_attempts enable row level security;
revoke all on table public.eo_mobile_scanner_pairings, public.eo_mobile_scanner_attempts from public, anon, authenticated;
grant select, insert, update on table public.eo_mobile_scanner_pairings to service_role;
grant select, insert, update on table public.eo_mobile_scanner_attempts to service_role;

create or replace function public.exceptionops_issue_mobile_scanner_pairing(
  p_owner_user_id uuid,
  p_robot_id text,
  p_code_hash text,
  p_peer_id text,
  p_desktop_token_hash text
) returns table(pairing_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  most_recent timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('eo-mobile-pair:' || p_owner_user_id::text, 0));

  if not exists (
    select 1 from public.profiles p
    where p.id = p_owner_user_id and p.is_active = true and p.role in ('admin','supervisor','technician')
  ) then
    raise exception 'active_profile_required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.robots r where r.id::text = p_robot_id) then
    raise exception 'robot_not_found' using errcode = 'P0002';
  end if;

  select p.created_at into most_recent
  from public.eo_mobile_scanner_pairings p
  where p.owner_user_id = p_owner_user_id
  order by p.created_at desc limit 1;
  if most_recent is not null and most_recent > pg_catalog.clock_timestamp() - interval '10 seconds' then
    raise exception 'pairing_rate_limited' using errcode = '55P03';
  end if;

  update public.eo_mobile_scanner_pairings
    set status = case when status = 'pending' and expires_at <= pg_catalog.clock_timestamp() then 'expired' else 'revoked' end,
        code_hash = null
  where owner_user_id = p_owner_user_id and status in ('pending','connected');

  return query
  insert into public.eo_mobile_scanner_pairings as new_pair (
    owner_user_id, robot_id, code_hash, peer_id, desktop_token_hash, expires_at
  ) values (
    p_owner_user_id, p_robot_id, p_code_hash, p_peer_id, p_desktop_token_hash,
    pg_catalog.clock_timestamp() + interval '5 minutes'
  ) returning new_pair.id, new_pair.expires_at;
end;
$$;

create or replace function public.exceptionops_claim_mobile_scanner_pairing(
  p_code_hash text,
  p_source_hash text,
  p_mobile_token_hash text
) returns table(ok boolean, reason text, pairing_id uuid, peer_id text, robot_id text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  rate public.eo_mobile_scanner_attempts%rowtype;
  pairing public.eo_mobile_scanner_pairings%rowtype;
  current_time timestamptz := pg_catalog.clock_timestamp();
begin
  insert into public.eo_mobile_scanner_attempts(source_hash, window_started_at, attempt_count)
  values (p_source_hash, current_time, 0) on conflict (source_hash) do nothing;
  select * into rate from public.eo_mobile_scanner_attempts where source_hash = p_source_hash for update;

  if rate.blocked_until is not null and rate.blocked_until > current_time then
    return query select false, 'rate_limited', null::uuid, null::text, null::text;
    return;
  end if;
  if rate.window_started_at < current_time - interval '30 seconds' then
    rate.window_started_at := current_time;
    rate.attempt_count := 0;
    rate.blocked_until := null;
  end if;
  rate.attempt_count := least(rate.attempt_count + 1, 5);
  if rate.attempt_count >= 5 then rate.blocked_until := current_time + interval '30 seconds'; end if;
  update public.eo_mobile_scanner_attempts
  set window_started_at = rate.window_started_at, attempt_count = rate.attempt_count, blocked_until = rate.blocked_until
  where source_hash = p_source_hash;

  select * into pairing
  from public.eo_mobile_scanner_pairings p
  where p.code_hash = p_code_hash
  for update;
  if not found then
    return query select false, 'invalid_code', null::uuid, null::text, null::text;
    return;
  end if;
  if pairing.status <> 'pending' or pairing.expires_at <= current_time then
    if pairing.status = 'pending' then
      update public.eo_mobile_scanner_pairings set status = 'expired', code_hash = null where id = pairing.id;
    end if;
    return query select false, 'expired_code', null::uuid, null::text, null::text;
    return;
  end if;

  update public.eo_mobile_scanner_pairings
  set status = 'connected', code_hash = null, mobile_token_hash = p_mobile_token_hash,
      connected_at = current_time, last_seen_at = current_time
  where id = pairing.id;
  update public.eo_mobile_scanner_attempts
  set attempt_count = 0, blocked_until = null, window_started_at = current_time
  where source_hash = p_source_hash;
  return query select true, 'ok', pairing.id, pairing.peer_id, pairing.robot_id;
end;
$$;

revoke all on function public.exceptionops_issue_mobile_scanner_pairing(uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.exceptionops_claim_mobile_scanner_pairing(text,text,text) from public, anon, authenticated;
grant execute on function public.exceptionops_issue_mobile_scanner_pairing(uuid,text,text,text,text) to service_role;
grant execute on function public.exceptionops_claim_mobile_scanner_pairing(text,text,text) to service_role;

comment on table public.eo_mobile_scanner_pairings is 'Ephemeral, server-validated pairing sessions for the mobile ExceptionOps scanner; contains only token hashes.';
comment on table public.eo_mobile_scanner_attempts is 'Hashed source rate-limit windows for mobile scanner pairing attempts.';

commit;
