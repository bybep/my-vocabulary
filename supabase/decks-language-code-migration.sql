-- Preview only — run in Supabase SQL Editor AFTER you review.
-- Migrates decks.language from display names → BCP-47 codes (en/ja/vi/…)
-- and adds optional language_label for custom ("und") languages.

-- 1) New column for custom language display name (when language = 'und')
alter table public.decks
  add column if not exists language_label text not null default '';

-- 2) Normalize known legacy values (case-insensitive)
update public.decks
set language = 'en'
where lower(trim(language)) in ('english', 'en');

update public.decks
set language = 'ja'
where lower(trim(language)) in ('japanese', 'ja', 'jp');

update public.decks
set language = 'vi'
where lower(trim(language)) in ('vietnamese', 'vi');

update public.decks
set language = 'zh'
where lower(trim(language)) in ('chinese', 'mandarin', 'zh', 'zh-cn', 'zh-tw');

update public.decks
set language = 'ko'
where lower(trim(language)) in ('korean', 'ko');

update public.decks
set language = 'fr'
where lower(trim(language)) in ('french', 'fr');

update public.decks
set language = 'de'
where lower(trim(language)) in ('german', 'de');

update public.decks
set language = 'es'
where lower(trim(language)) in ('spanish', 'es');

-- 3) Any remaining free-text names → und + keep original as label
update public.decks
set
  language_label = case
    when coalesce(nullif(trim(language_label), ''), '') = '' then trim(language)
    else language_label
  end,
  language = 'und'
where language !~ '^[a-z]{2,3}(-[A-Za-z0-9]+)*$'
  and lower(trim(language)) <> 'und';

-- 4) Default for new rows
alter table public.decks
  alter column language set default 'en';

-- Optional check (commented): count by language after migration
-- select language, count(*) from public.decks group by 1 order by 2 desc;
