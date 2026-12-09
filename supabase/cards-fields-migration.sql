-- ============================================================
-- Cards field split — REVIEW BEFORE RUNNING
-- Adds structured columns; keeps front/back/pronunciation/… intact.
-- Parses trailing "(English Term)" from `back` into term_en / meaning_vi.
-- ============================================================

-- 1) New columns (nullable / default empty — safe to re-run)
alter table public.cards add column if not exists term text;
alter table public.cards add column if not exists reading text;
alter table public.cards add column if not exists meaning_vi text;
alter table public.cards add column if not exists term_en text;
alter table public.cards add column if not exists pos text;
alter table public.cards add column if not exists example_vi text;
alter table public.cards add column if not exists note text;

-- 2) Backfill from existing columns (only fill when new col is empty)
update public.cards
set
  term = coalesce(nullif(term, ''), front),
  reading = coalesce(nullif(reading, ''), pronunciation),
  pos = coalesce(nullif(pos, ''), nullif(part_of_speech, '')),
  example_vi = coalesce(nullif(example_vi, ''), example_translation),
  note = coalesce(nullif(note, ''), notes)
where true;

-- 3) Split `back` like: "xử lý tuần tự (Sequential Processing)"
--    → meaning_vi = "xử lý tuần tự", term_en = "Sequential Processing"
--    Only when meaning_vi / term_en still empty and back matches the pattern.
update public.cards
set
  meaning_vi = trim(both from regexp_replace(back, '\s*\(([^()]*)\)\s*$', '')),
  term_en = trim(both from substring(back from '\(([^()]*)\)\s*$'))
where (meaning_vi is null or meaning_vi = '')
  and (term_en is null or term_en = '')
  and back ~ '\([^()]+\)\s*$';

-- 4) Remaining rows: whole back → meaning_vi
update public.cards
set meaning_vi = back
where (meaning_vi is null or meaning_vi = '')
  and back is not null
  and back <> '';

-- Optional check after run:
-- select id, front, back, term, reading, meaning_vi, term_en, pos
-- from public.cards
-- limit 20;
