-- Card images + example-sentence credit. Safe to re-run.
-- Run in Supabase SQL Editor after schema.sql / cards-fields-migration.sql.

-- ---------- Cards columns ----------
alter table public.cards add column if not exists image_path text;
alter table public.cards add column if not exists example_reading text;
alter table public.cards add column if not exists example_source text;
alter table public.cards add column if not exists example_source_id text;
alter table public.cards add column if not exists example_source_url text;
alter table public.cards add column if not exists example_license text;
alter table public.cards add column if not exists example_owner text;

create index if not exists cards_image_path_idx on public.cards (image_path)
  where image_path is not null and image_path <> '';

-- ---------- Search cache (Edge Functions / service role only) ----------
create table if not exists public.api_search_cache (
  cache_key text primary key,
  payload jsonb not null,
  expires_at timestamptz not null
);
alter table public.api_search_cache enable row level security;
revoke all on table public.api_search_cache from anon, authenticated;

-- ---------- Storage bucket: card-images ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'card-images',
  'card-images',
  true,
  102400,
  array['image/webp', 'image/jpeg']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Read: anyone (public decks + <img> tags). Write/delete: own folder only.
drop policy if exists "card_images_select" on storage.objects;
create policy "card_images_select" on storage.objects
  for select to public
  using (bucket_id = 'card-images');

drop policy if exists "card_images_insert" on storage.objects;
create policy "card_images_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'card-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "card_images_update" on storage.objects;
create policy "card_images_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'card-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'card-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "card_images_delete" on storage.objects;
create policy "card_images_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'card-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
