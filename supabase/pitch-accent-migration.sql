-- Japanese pitch accent. Safe to re-run.
-- pitch_accent stays null when Kanjium has no matching word + reading.
-- Profile toggle defaults to showing pitch accent. Existing row policies stay in place.

alter table public.cards
  add column if not exists pitch_accent smallint[];

alter table public.cards drop constraint if exists cards_pitch_accent_check;
alter table public.cards
  add constraint cards_pitch_accent_check
  check (
    pitch_accent is null
    or (
      cardinality(pitch_accent) > 0
      and 0 <= all (pitch_accent)
      and 30 >= all (pitch_accent)
    )
  );

alter table public.profiles
  add column if not exists show_pitch_accent boolean not null default true;

alter table public.profiles enable row level security;
alter table public.cards enable row level security;
