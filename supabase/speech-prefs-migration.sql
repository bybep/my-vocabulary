-- Japanese speech preferences. Safe to re-run.
-- Auto-read defaults off. Existing row policies stay in place.

alter table public.profiles
  add column if not exists speech_voice text not null default '';

alter table public.profiles
  add column if not exists speech_rate numeric not null default 1;

alter table public.profiles drop constraint if exists profiles_speech_rate_check;
alter table public.profiles
  add constraint profiles_speech_rate_check
  check (speech_rate in (0.75, 1));

alter table public.profiles
  add column if not exists speech_auto_read boolean not null default false;

alter table public.profiles enable row level security;
