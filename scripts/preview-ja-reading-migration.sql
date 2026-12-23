-- Read-only preview. Do not run the UPDATE until the owner agrees.
-- Deck is Japanese, POS value is kana (parentheses, ー, spaces allowed), reading is empty.

with candidates as (
  select
    c.id,
    d.id as deck_id,
    d.title as deck_title,
    d.language,
    c.front,
    coalesce(nullif(btrim(c.pos), ''), nullif(btrim(c.part_of_speech), '')) as pos_value,
    coalesce(nullif(btrim(c.reading), ''), nullif(btrim(c.pronunciation), '')) as reading_value
  from public.cards c
  join public.decks d on d.id = c.deck_id
  where (d.language = 'ja' or d.language like 'ja-%' or lower(d.language) = 'japanese')
    and coalesce(nullif(btrim(c.reading), ''), nullif(btrim(c.pronunciation), '')) is null
    and coalesce(nullif(btrim(c.pos), ''), nullif(btrim(c.part_of_speech), '')) ~ '^[ぁ-ゖァ-ヺーゝゞヽヾ\s()（）]+$'
    and coalesce(nullif(btrim(c.pos), ''), nullif(btrim(c.part_of_speech), '')) ~ '[ぁ-ゖァ-ヺ]'
)
select
  (select count(*) from candidates) as candidate_count;

select
  c.id,
  d.title as deck_title,
  d.language,
  c.front,
  coalesce(nullif(btrim(c.pos), ''), nullif(btrim(c.part_of_speech), '')) as pos_value,
  c.pos,
  c.part_of_speech,
  c.reading,
  c.pronunciation
from public.cards c
join public.decks d on d.id = c.deck_id
where (d.language = 'ja' or d.language like 'ja-%' or lower(d.language) = 'japanese')
  and coalesce(nullif(btrim(c.reading), ''), nullif(btrim(c.pronunciation), '')) is null
  and coalesce(nullif(btrim(c.pos), ''), nullif(btrim(c.part_of_speech), '')) ~ '^[ぁ-ゖァ-ヺーゝゞヽヾ\s()（）]+$'
  and coalesce(nullif(btrim(c.pos), ''), nullif(btrim(c.part_of_speech), '')) ~ '[ぁ-ゖァ-ヺ]'
order by d.title, c.front
limit 20;
