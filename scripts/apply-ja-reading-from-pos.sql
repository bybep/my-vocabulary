update public.cards c
set
  pronunciation = btrim(c.part_of_speech),
  part_of_speech = '',
  updated_at = now()
from public.decks d
where d.id = c.deck_id
  and (d.language = 'ja' or d.language like 'ja-%')
  and btrim(coalesce(c.pronunciation, '')) = ''
  and btrim(coalesce(c.part_of_speech, '')) ~ '^[ぁ-ゖァ-ヺーゝゞヽヾ[:space:]()（）]+$'
  and btrim(c.part_of_speech) ~ '[ぁ-ゖァ-ヺ]';
