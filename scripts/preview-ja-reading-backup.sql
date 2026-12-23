select
  c.id,
  c.deck_id,
  d.title as deck_title,
  d.language,
  c.front,
  c.back,
  c.pronunciation,
  c.part_of_speech,
  c.example,
  c.example_translation,
  c.notes,
  c.updated_at
from public.cards c
join public.decks d on d.id = c.deck_id
where (d.language = 'ja' or d.language like 'ja-%')
  and btrim(coalesce(c.pronunciation, '')) = ''
  and btrim(coalesce(c.part_of_speech, '')) ~ '^[ぁ-ゖァ-ヺーゝゞヽヾ[:space:]()（）]+$'
  and btrim(coalesce(c.part_of_speech, '')) ~ '[ぁ-ゖァ-ヺ]'
order by c.id;
