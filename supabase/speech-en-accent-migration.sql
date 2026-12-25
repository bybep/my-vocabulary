-- English speech accent. Safe to re-run. Default is American English.
alter table public.profiles
  add column if not exists speech_en_accent text not null default 'en-US';

alter table public.profiles drop constraint if exists profiles_speech_en_accent_check;
alter table public.profiles
  add constraint profiles_speech_en_accent_check
  check (speech_en_accent in ('en-US', 'en-GB'));
