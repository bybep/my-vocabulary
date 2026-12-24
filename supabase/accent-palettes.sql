-- Allow all accent palettes on existing profiles table.
-- Run once in Supabase SQL Editor.

alter table public.profiles drop constraint if exists profiles_accent_color_check;

alter table public.profiles
  add constraint profiles_accent_color_check
  check (accent_color in (
    'purple', 'cyan', 'blue',
    'peach', 'matcha', 'rose',
    'sky', 'honey', 'ink', 'citrus',
    'momiji', 'indigo', 'sakura', 'kurumi', 'sumi', 'beni'
  ));
