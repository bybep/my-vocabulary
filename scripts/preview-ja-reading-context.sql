select
  count(*) filter (where btrim(coalesce(c.part_of_speech, '')) <> '') as ja_with_pos,
  count(*) filter (where btrim(coalesce(c.pronunciation, '')) <> '') as ja_with_reading,
  count(*) filter (
    where btrim(coalesce(c.pronunciation, '')) = ''
      and btrim(coalesce(c.part_of_speech, '')) ~ '^[ぁ-ゖァ-ヺーゝゞヽヾ[:space:]()（）]+$'
      and btrim(coalesce(c.part_of_speech, '')) ~ '[ぁ-ゖァ-ヺ]'
  ) as would_move,
  count(*) filter (
    where btrim(coalesce(c.pronunciation, '')) <> ''
      and btrim(coalesce(c.part_of_speech, '')) ~ '^[ぁ-ゖァ-ヺーゝゞヽヾ[:space:]()（）]+$'
      and btrim(coalesce(c.part_of_speech, '')) ~ '[ぁ-ゖァ-ヺ]'
  ) as kana_pos_but_reading_filled,
  count(*) as ja_cards
from public.cards c
join public.decks d on d.id = c.deck_id
where d.language = 'ja' or d.language like 'ja-%';
