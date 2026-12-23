select count(*) as candidate_count
from public.cards c
join public.decks d on d.id = c.deck_id
where (d.language = 'ja' or d.language like 'ja-%')
  and btrim(coalesce(c.pronunciation, '')) = ''
  and btrim(coalesce(c.part_of_speech, '')) ~ '^[ぁ-ゖァ-ヺーゝゞヽヾ[:space:]()（）]+$'
  and btrim(coalesce(c.part_of_speech, '')) ~ '[ぁ-ゖァ-ヺ]';
