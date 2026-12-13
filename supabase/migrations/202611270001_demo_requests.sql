-- Public demo requests: accepts normalized emails without exposing submitted rows.
create table if not exists public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  created_at timestamptz not null default now(),
  constraint demo_requests_email_valid check (
    email = lower(btrim(email))
    and char_length(email) between 6 and 254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  )
);

create unique index if not exists demo_requests_email_daily_limit
  on public.demo_requests (email, ((created_at at time zone 'UTC')::date));

alter table public.demo_requests enable row level security;
revoke all on public.demo_requests from anon, authenticated;
grant insert (email) on public.demo_requests to anon, authenticated;

drop policy if exists demo_requests_submit_valid_email on public.demo_requests;
create policy demo_requests_submit_valid_email
  on public.demo_requests
  for insert
  to anon, authenticated
  with check (
    email = lower(btrim(email))
    and char_length(email) between 6 and 254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  );
