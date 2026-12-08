-- Genius Challenge: the 100-day daily scoreboard for detailers (Challenge tab).
-- Members read their own rows; every write goes through the genius-challenge edge function
-- (service role), which enforces the rules: today or yesterday only, at least one number.

create table if not exists public.gc_participants (
  user_id          uuid primary key references public.profiles (id) on delete cascade,
  business_id      uuid references public.businesses (id) on delete set null,
  email            text not null,
  first_name       text,
  lang             text not null default 'en' check (lang in ('en', 'es')),
  timezone         text not null default 'America/New_York',
  start_date       date not null,
  targets          jsonb not null default '{}'::jsonb,
  reminders        boolean not null default true,
  last_reminded_on date,
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
comment on table public.gc_participants is 'Genius Challenge members. Written only by the genius-challenge edge function.';

create table if not exists public.gc_logs (
  user_id     uuid not null references public.gc_participants (user_id) on delete cascade,
  log_date    date not null,
  day_number  int not null check (day_number between 1 and 100),
  numbers     jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, log_date)
);
comment on table public.gc_logs is 'One row per member per logged day. Written only by the genius-challenge edge function.';
create index if not exists gc_logs_date_idx on public.gc_logs (log_date);

-- invite_code: in the course email links; lets a new sign-up skip manual approval.
-- cron_key: sent by the hourly reminder job.
create table if not exists public.gc_config (
  key   text primary key,
  value text not null
);
comment on table public.gc_config is 'Genius Challenge settings and secrets. Service role only.';

alter table public.gc_participants enable row level security;
alter table public.gc_logs enable row level security;
alter table public.gc_config enable row level security;

create policy gc_participants_read on public.gc_participants for select
  using (user_id = auth.uid() or get_my_role() = 'super_admin');
create policy gc_logs_read on public.gc_logs for select
  using (user_id = auth.uid() or get_my_role() = 'super_admin');
-- gc_config: no policies, so only the service role can read it.

insert into public.gc_config (key, value) values
  ('invite_code', 'GC' || upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 10))),
  ('cron_key', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;
