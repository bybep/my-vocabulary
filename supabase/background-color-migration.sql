-- Accent palettes and page background preference. Safe to re-run.
-- Existing row policies stay in place.

alter table public.profiles drop constraint if exists profiles_accent_color_check;

alter table public.profiles
  add constraint profiles_accent_color_check
  check (accent_color in (
    'purple', 'cyan', 'blue',
    'peach', 'matcha', 'rose',
    'sky', 'honey', 'ink', 'citrus',
    'momiji', 'indigo', 'sakura', 'kurumi', 'sumi', 'beni'
  ));

alter table public.profiles
  add column if not exists background_color text not null default 'accent';

alter table public.profiles drop constraint if exists profiles_background_color_check;

alter table public.profiles
  add constraint profiles_background_color_check
  check (background_color in (
    'accent', 'white', 'cream', 'sand', 'sky', 'mint', 'lavender', 'peach', 'gray'
  ));

alter table public.profiles enable row level security;
