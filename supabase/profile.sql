-- Profile + avatar storage — run once in Supabase SQL Editor
-- Safe to re-run.

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  username text unique,
  email text not null default '',
  bio text not null default '',
  country text not null default '',
  avatar_url text,
  native_language text not null default 'Vietnamese',
  learning_languages text[] not null default '{}',
  preferred_mode text not null default 'flashcards'
    check (preferred_mode in ('flashcards', 'quiz')),
  theme text not null default 'system'
    check (theme in ('light', 'dark', 'system')),
  accent_color text not null default 'purple'
    check (accent_color in ('purple', 'cyan', 'blue', 'peach', 'matcha', 'rose', 'sky', 'honey', 'ink', 'citrus', 'momiji', 'indigo', 'sakura', 'kurumi', 'sumi', 'beni')),
  background_color text not null default 'accent'
    check (background_color in ('accent', 'white', 'cream', 'sand', 'sky', 'mint', 'lavender', 'peach', 'gray')),
  ui_language text not null default 'en'
    check (ui_language in ('en', 'vi', 'ja')),
  season_effects boolean not null default true,
  show_pitch_accent boolean not null default true,
  speech_voice text not null default '',
  speech_en_accent text not null default 'en-US'
    check (speech_en_accent in ('en-US', 'en-GB')),
  speech_rate numeric not null default 1
    check (speech_rate in (0.75, 1)),
  speech_auto_read boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_username_idx on public.profiles (username);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select to authenticated
  using (id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles for insert to authenticated
  with check (id = auth.uid());

grant select, insert, update, delete on table public.profiles to authenticated;

-- Auto-create profile when a user signs up (no duplicate rows)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, 'user'), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for existing users
insert into public.profiles (id, email, full_name)
select u.id, coalesce(u.email, ''), split_part(coalesce(u.email, 'user'), '@', 1)
from auth.users u
on conflict (id) do nothing;

-- Delete own account (cascades decks/cards via owner_id / user_id FKs)
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_own_account() from public;
grant execute on function public.delete_own_account() to authenticated;

-- ---------- Avatar storage bucket ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read" on storage.objects for select to public
  using (bucket_id = 'avatars');

drop policy if exists "avatars_insert_own" on storage.objects;
create policy "avatars_insert_own" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_update_own" on storage.objects;
create policy "avatars_update_own" on storage.objects for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_delete_own" on storage.objects;
create policy "avatars_delete_own" on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
