-- Background season effects preference. Safe to re-run.
-- Default on. Existing row policies stay in place.

alter table public.profiles
  add column if not exists season_effects boolean not null default true;

alter table public.profiles enable row level security;
